/**
 * The notes of an event (RFC 8984 §4.2.2 `description`). They come as plain text or, with
 * `descriptionContentType` "text/html" (§4.2.3), as HTML: Stalwart gives a STYLED-DESCRIPTION that
 * way (calcard, jscalendar/import/convert.rs), from 1.3 also for events Outlook writes over EWS,
 * MAPI or ActiveSync, such as Teams invitations. Google Calendar writes HTML as plain text, which
 * is recognised by its look. HTML is shown cleaned like a mail, and edited, mailed and exported as
 * its text.
 */
import { escapeHtml, htmlToText, linkify, linkParts, mailDocument, sanitizeMailHtml } from "./html";
import type { CalendarEvent } from "./jscalendar";

export type Notes = Pick<CalendarEvent, "description" | "descriptionContentType">;

/** Tags Google Calendar writes into a description (with its own wrapper `<html-blob>`). */
const GOOGLE_TAG =
  /<\/?(?:html-blob|a|b|i|u|s|strong|em|br|p|div|span|ul|ol|li|h[1-6]|hr)(?:\s[^<>]*)?\/?>/gi;

/**
 * Google Calendar writes HTML into a DESCRIPTION that iCalendar holds as plain text, without
 * ALTREP or X-ALT-DESC, so it comes as text/plain or without a type (#584); the details of a Meet
 * call follow as lines of text. Such text counts as HTML when every `<` in it opens one of
 * Google's tags, there are at least two, and one of them is Google's wrapper or a link with an
 * address: text that quotes tags (`mit <b>fett</b> hervorheben`, `mit <br> umbrechen`) or has
 * angle brackets of its own (`<Name>`, `a < b`) stays text.
 */
const looksLikeGoogleHtml = (text: string): boolean =>
  (text.match(GOOGLE_TAG)?.length ?? 0) >= 2 &&
  /<(?:html-blob[\s>]|a\s[^<>]*href=)/i.test(text) &&
  !text.replace(GOOGLE_TAG, "").includes("<");

/** A media type, parameters allowed ("text/html; charset=utf-8"). */
const isType = (type: string | undefined, wanted: string) =>
  new RegExp(`^\\s*${wanted}\\s*(;|$)`, "i").test(type ?? "");

/** HTML by its media type, or Google's HTML in text (left out, the type is text/plain). */
export const isHtmlDescription = (event: Notes): boolean => {
  const type = event.descriptionContentType;
  if (isType(type, "text/html")) return true;
  return (
    (!type?.trim() || isType(type, "text/plain")) && looksLikeGoogleHtml(event.description ?? "")
  );
};

const textNodes = (node: Node): Text[] =>
  node.nodeType === Node.TEXT_NODE ? [node as Text] : [...node.childNodes].flatMap(textNodes);

/**
 * Web addresses written as text (the Meet link in the lines Google adds) become links, as in notes
 * as text; text inside a link stays. Parsed into a document of its own, which loads and runs
 * nothing; without DOMParser (on the server) the HTML stays as it is.
 */
const withBareLinks = (html: string): string => {
  if (typeof DOMParser === "undefined") return html;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const text of textNodes(parsed.body)) {
    const parts = linkParts(text.textContent ?? "");
    if (text.parentElement?.closest("a") || !parts.some((part) => part.link)) continue;
    text.replaceWith(
      ...parts.map(({ text: part, link }) => {
        if (!link) return part;
        const anchor = parsed.createElement("a");
        anchor.setAttribute("href", part);
        anchor.textContent = part;
        return anchor;
      }),
    );
  }
  return parsed.body.innerHTML;
};

/**
 * Notes in HTML as HTML; Google's keep the line breaks of their text part as `<br>`, and the
 * addresses in it become links.
 */
export const descriptionHtml = (event: Notes): string => {
  const description = event.description ?? "";
  return isType(event.descriptionContentType, "text/html")
    ? description
    : withBareLinks(description.replace(/\r?\n/g, "<br>"));
};

/**
 * Puts the target of each web link behind its text, `Text <URL>`, as Outlook writes links in the
 * text part of a mail; a link that shows its address stays as it is. What is no text (`<style>`,
 * `<script>`, `<title>`) goes, so its content does not become text. Line breaks in the source
 * are spaces in HTML. Parsed into a document of its own, which loads and runs nothing.
 */
const withLinkTargets = (html: string): string => {
  if (typeof DOMParser === "undefined") return html;
  const parsed = new DOMParser().parseFromString(html.replace(/\s*\n\s*/g, " "), "text/html");
  for (const element of parsed.querySelectorAll("style, script, template, title")) element.remove();
  for (const link of parsed.body.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const href = link.getAttribute("href")?.trim() ?? "";
    if (/^https?:\/\//i.test(href) && link.textContent?.trim() !== href) link.after(` <${href}>`);
  }
  return parsed.body.innerHTML;
};

/** The notes as text: for the form, the invitation mail and iCalendar's DESCRIPTION. */
export const descriptionText = (event: Notes): string => {
  if (!event.description) return "";
  if (!isHtmlDescription(event)) return event.description;
  return htmlToText(withLinkTargets(descriptionHtml(event)))
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
};

/**
 * A picture from the internet loses its address in the cleaning. Notes offer no "load pictures"
 * as a mail does, so it goes from sight instead of showing as a broken picture (a Teams logo).
 */
const HIDE_BLOCKED = "<style>img:not([src]) { display: none; }</style>";

/**
 * The document of the frame that shows notes in HTML, cleaned as a mail is (html.ts): no scripts,
 * event handlers or forms, links in a new tab, no picture or style from the internet, the CSP of
 * the mail behind it.
 */
export const notesDocument = (html: string, dark: boolean): string =>
  mailDocument(
    HIDE_BLOCKED +
      sanitizeMailHtml(html, { allowRemote: false, cidUrls: {}, dark, headStyles: true }).html,
    dark,
  );

/**
 * The notes as the form saves them. HTML notes whose text was not changed stay HTML; changed,
 * they become the text of the form, so nothing of what someone wrote there is lost.
 */
export const savedDescription = (
  text: string,
  existing?: Notes,
): Pick<CalendarEvent, "descriptionContentType"> & { description: string | null } => {
  const trimmed = text.trim();
  if (!existing || !isHtmlDescription(existing)) return { description: trimmed || null };
  return trimmed === descriptionText(existing).trim()
    ? {
        description: existing.description ?? null,
        descriptionContentType: existing.descriptionContentType,
      }
    : { description: trimmed || null, descriptionContentType: "text/plain" };
};

/** A web address in angle brackets, as Outlook and Teams put a link's target in plain text. */
const LINK_IN_BRACKETS = /<(https?:\/\/[^\s<>]+)>/;

/**
 * What comes before a link's text on its line and stays text: an introduction ending in a colon
 * (`Für Organisatoren: Besprechungsoptionen<…>`) and what stands between two links
 * (`Besprechungsoptionen<…> | Einwahl-PIN<…>`).
 */
const LEAD = /^(?:.*:\s+)?[\s|·•,;–-]*/;

/**
 * The label of a link in brackets: the text before it on the line, right before it or one space
 * apart (`Teilnehmen<URL>`, `Teilnehmen <URL>`), after its lead and after a free web address
 * before it, which stays a link of its own. None when that text is empty or
 * itself a web address: then the address stays visible as it is.
 */
/** Where the last free web address in a text ends (0 without one): a label starts after it. */
const afterLastAddress = (text: string): number =>
  linkParts(text).reduce(
    (state, part) => {
      const end = state.at + part.text.length;
      return { at: end, after: part.link ? end : state.after };
    },
    { at: 0, after: 0 },
  ).after;

const labelOf = (before: string): { lead: string; label: string } | null => {
  if (!/\S ?$/.test(before)) return null;
  const cut = afterLastAddress(before);
  const lead = before.slice(0, cut) + (LEAD.exec(before.slice(cut))?.[0] ?? "");
  const label = before.slice(lead.length).trimEnd();
  return label && !/^https?:\/\/\S+$/.test(label) ? { lead, label } : null;
};

/** A line split at its links in brackets (`split` puts them at the odd indices), as HTML. */
const lineHtml = (line: string): string => {
  const parts = line.split(LINK_IN_BRACKETS);
  return parts
    .map((part, index) => {
      if (index % 2 === 1) {
        const labelled = labelOf(parts[index - 1] ?? "");
        return labelled
          ? `<a href="${escapeHtml(part)}">${escapeHtml(labelled.label)}</a>`
          : `&lt;${linkify(part)}&gt;`;
      }
      const labelled = index + 1 < parts.length ? labelOf(part) : null;
      return linkify(labelled ? labelled.lead : part);
    })
    .join("");
};

/**
 * Plain notes with links written as `Text<URL>` (a Teams invitation that came by mail), as HTML in
 * which the text is the link and the long address goes from sight; null when there is no such link,
 * so the notes stay text. Shown like notes in HTML, whose link guard then asks before a link whose
 * text names another address than it leads to.
 */
export const labelledLinksHtml = (text: string): string | null => {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const labelled = lines.some((line) =>
    line
      .split(LINK_IN_BRACKETS)
      .some((_part, index, parts) => index % 2 === 1 && labelOf(parts[index - 1] ?? "")),
  );
  if (!labelled) return null;
  return lines
    .map(lineHtml)
    .join("\n")
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");
};
