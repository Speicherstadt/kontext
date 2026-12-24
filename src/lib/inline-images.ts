/**
 * Images in the text of a mail being written. In the editor an image shows from a local object
 * URL and carries its Content-ID as `data-cid`; the mail sends `src="cid:…"` with the image as a
 * part of its own (mail-structure.ts, mime.ts). A draft opened again goes the other way. Pure
 * apart from parsing in a document of its own, which loads nothing.
 */

import type { BodyPart } from "@/model/jmap";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

/** A new Content-ID: unique, and an addr-spec as RFC 2392 wants it. */
export const newCid = (id: string): string => `bild-${id}@kontext`;

/**
 * The HTML to send: each image with a Content-ID points to it (`cid:`), the local URL and the
 * mark are gone; `cids` are the images the text still shows.
 */
export const sendableHtml = (html: string): { html: string; cids: string[] } => {
  if (!html.includes("data-cid")) return { html, cids: [] };
  const doc = parse(html);
  const cids: string[] = [];
  for (const img of doc.querySelectorAll("img[data-cid]")) {
    const cid = img.getAttribute("data-cid")!;
    img.setAttribute("src", `cid:${cid}`);
    img.removeAttribute("data-cid");
    cids.push(cid);
  }
  return { html: doc.body.innerHTML, cids: [...new Set(cids)] };
};

/**
 * The images of a draft or a quoted mail marked with their Content-ID, before the HTML is cleaned
 * (which turns `cid:` into the local URL and would lose which image it was). A mark the mail
 * brings along goes: with it, another picture than the one shown here would be sent.
 */
export const markCids = (html: string): string => {
  if (!/src\s*=\s*["']?cid:|data-cid/i.test(html)) return html;
  const doc = parse(html);
  for (const img of doc.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    if (/^cid:/i.test(src)) img.setAttribute("data-cid", cidOfUrl(src));
    else img.removeAttribute("data-cid");
  }
  return doc.body.innerHTML;
};

/** A Content-ID without the angle brackets of its header form (RFC 2392 §2). */
export const bareCid = (cid: string): string => cid.replace(/^<|>$/g, "");

/**
 * The Content-ID a `cid:` URL names: without the prefix, its %-encoded characters decoded
 * (RFC 2392 §2). One that does not decode stays as written.
 */
export const cidOfUrl = (url: string): string => {
  const cid = bareCid(url.slice(4));
  try {
    return decodeURIComponent(cid);
  } catch {
    return cid;
  }
};

/**
 * The parts a mail shows by their Content-ID, each once: an inline image after the HTML inside
 * multipart/alternative is in htmlBody and in attachments (RFC 8621 §4.1.4; Stalwart's
 * mail-parser, src/parser/classify.rs `rfc8621_lists`).
 */
export const inlineParts = (email: { attachments: BodyPart[]; htmlBody: BodyPart[] }): BodyPart[] =>
  [...email.attachments, ...email.htmlBody].filter(
    (part, index, all) =>
      part.cid &&
      part.blobId &&
      all.findIndex((other) => other.blobId === part.blobId && other.cid === part.cid) === index,
  );

/** The Content-IDs of the images a text being written shows (`data-cid`). */
export const shownCids = (html: string): string[] => {
  if (!html.includes("data-cid")) return [];
  const images = parse(html).querySelectorAll("img[data-cid]");
  return [...new Set(Array.from(images, (img) => img.getAttribute("data-cid")!))];
};
