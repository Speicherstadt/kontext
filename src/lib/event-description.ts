/**
 * The notes of an event (RFC 8984 §4.2.2 `description`). They come as plain text or, with
 * `descriptionContentType` "text/html" (§4.2.3), as HTML: Stalwart gives a STYLED-DESCRIPTION that
 * way (calcard, jscalendar/import/convert.rs), from 1.3 also for events Outlook writes over EWS,
 * MAPI or ActiveSync, such as Teams invitations. HTML is shown cleaned like a mail, and edited,
 * mailed and exported as its text.
 */
import { htmlToText, mailDocument, sanitizeMailHtml } from "./html";
import type { CalendarEvent } from "./jscalendar";

export type Notes = Pick<CalendarEvent, "description" | "descriptionContentType">;

/** A media type, parameters allowed ("text/html; charset=utf-8"); left out it is text/plain. */
export const isHtmlDescription = (event: Notes): boolean =>
  /^\s*text\/html\s*(;|$)/i.test(event.descriptionContentType ?? "");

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
  return htmlToText(withLinkTargets(event.description))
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
