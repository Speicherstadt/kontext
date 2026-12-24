/**
 * Mail bodies: turning plain text into HTML, cleaning foreign HTML before it is shown, and building
 * the quoted original for replies. DOMPurify needs a DOM, so `sanitizeMailHtml` runs in the browser.
 */
import DOMPurify from "dompurify";
import { cidOfUrl } from "./inline-images";
import { lookup } from "./lookup";
import { darkBackgroundColor, darkStylesheet, darkTextColor, parseColor } from "./mail-colors";
import { cleanCss } from "./mail-css";

export const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Captures the URL, so `split` puts the links at the odd indices. `'` is a sub-delim inside a URL
 * (RFC 3986 2.2, `O'Brien`) but not its last character, so `'https://x'` keeps its quotes outside.
 * Typographic quotes and the ellipsis (`„https://x“`, `https://x…`) are no URL characters at all.
 */
const URL_PATTERN = /(\bhttps?:\/\/[^\s<>"]+[^\s<>"'.,;:!?)\]„“”‘’«»…])/;

export type TextPart = { text: string; link: boolean };

/** Plain text in parts, each web address (http, https) a part of its own. */
export const linkParts = (text: string): TextPart[] =>
  text
    .split(URL_PATTERN)
    .map((part, index) => ({ text: part, link: index % 2 === 1 }))
    .filter((part) => part.text);

/**
 * Links are found in the raw text and each part escaped on its own: matched on escaped text, the
 * pattern would run into the entities of `<URL>` or `"URL"` (`&gt`, `&quot`).
 */
export const linkify = (text: string): string =>
  linkParts(text)
    .map(({ text: part, link }) => {
      const escaped = escapeHtml(part);
      return link ? `<a href="${escaped}">${escaped}</a>` : escaped;
    })
    .join("");

/** Plain text to simple HTML: paragraphs, line breaks and clickable links. */
export const textToHtml = (text: string): string =>
  text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${linkify(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");

export type SanitizedMail = { html: string; blockedImages: number };

/**
 * A mail written as a whole document keeps its stylesheets in `<head>`: the rules for small
 * screens (`@media (max-width: 600px)`) that let a newsletter laid out 600 px wide fit a phone.
 * DOMPurify returns only the body, so they are moved to its start first (and kept there with
 * `FORCE_BODY`). A leading `<style>` of a fragment also lands in the head when parsed, and comes
 * along the same way.
 */
const withHeadStyles = (html: string): string => {
  if (typeof DOMParser === "undefined") return html;
  // Parsed into a document of its own, which loads and runs nothing.
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const styles = [...parsed.head.querySelectorAll("style")];
  if (styles.length === 0) return html;
  return styles.map((style) => style.outerHTML).join("") + parsed.body.innerHTML;
};

/** Attributes that make the browser fetch something (`href` only outside links, e.g. SVG `<image>`). */
const LOADING_ATTRIBUTES = ["src", "background", "poster", "href", "xlink:href"];
/** HTML's `<a>` and `<area>`, and SVG's `<a>`, whose `tagName` stays lower case. */
const isLink = (element: Element) => ["a", "area"].includes(element.localName);
/**
 * Outside links, `href` loads something only in SVG (`<image>`, `<use>`, gradients). Elsewhere it
 * is a link in disguise – Firefox follows MathML's – and goes, so no `cid:` turns into a URL there.
 */
const isSvg = (element: Element) => element.namespaceURI === "http://www.w3.org/2000/svg";

/**
 * Whether a URL stays inside the mail. Everything else is fetched: `//host` and `\\host` too, and a
 * relative path, which resolves against the app (a srcdoc document has its parent's base URL).
 */
const isLocalUrl = (url: string) => /^\s*(data:|#)/i.test(url);

/** Text and addresses that are only followed, never fetched. */
const TEXT_ATTRIBUTES = ["alt", "title", "cite", "longdesc", "usemap"];

/**
 * Text and addresses are no CSS; any other attribute might be read as CSS (SVG's fill, mask,
 * filter, …), so all others are cleaned as CSS, which leaves what fetches nothing as it is.
 */
const isCss = (name: string) =>
  !LOADING_ATTRIBUTES.includes(name) &&
  !TEXT_ATTRIBUTES.includes(name) &&
  !name.startsWith("aria-");

/**
 * Fixed colours in `style`, `<font color>` and `bgcolor`, turned for the dark theme
 * (mail-colors.ts). `style` is rewritten only where a colour changes, after it was cleaned;
 * the mail's `<style>` goes through `darkStylesheet`.
 */
const darkenColors = (element: Element) => {
  const style = (element as HTMLElement).style;
  if (style) {
    const text = style.color && darkTextColor(style.color);
    if (text) style.color = text;
    const background = style.backgroundColor && darkBackgroundColor(style.backgroundColor);
    // `background: white` is set as a whole; jsdom (the tests) ignores the longhand beside it.
    if (background && parseColor(style.getPropertyValue("background"))) {
      style.setProperty("background", background);
    } else if (background) style.backgroundColor = background;
  }
  const text = element.getAttribute?.("color");
  const darkText = text && element.localName === "font" ? darkTextColor(text) : null;
  if (darkText) element.setAttribute("color", darkText);
  const background = element.getAttribute?.("bgcolor");
  const darkBackground = background ? darkBackgroundColor(background) : null;
  if (darkBackground) element.setAttribute("bgcolor", darkBackground);
};

/** What runs, loads or asks for input; also taken out of a signature (signature-html.ts). */
export const FORBIDDEN_TAGS = [
  "script",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
];

/**
 * Cleans foreign mail HTML. Scripts, forms and event handlers go; links open in a new tab.
 * Remote images stay blocked (they reveal that the mail was read) until `allowRemote` is set:
 * every address that would be fetched goes (img, video poster, SVG image, CSS in style
 * attributes and `<style>`), counted in `blockedImages`. `cidUrls` maps Content-IDs of inline
 * images to local object URLs. `mailDocument` adds a CSP as a second line of defence. `dark`
 * turns colours set for white paper around, for the reading pane in the dark theme; a quote in a
 * reply or a printout keeps them. `headStyles` keeps the stylesheets of the mail's `<head>`, for
 * a mail shown in a frame of its own; a quote in the composer and a printout go without, as its
 * rules would hold for the whole page (the printed subject and head too). `knownUrls` are remote
 * images that stay although others are blocked: those of one's own signature, in one's own draft.
 */
export const sanitizeMailHtml = (
  html: string,
  {
    allowRemote,
    cidUrls,
    dark = false,
    headStyles = false,
    knownUrls = new Set(),
  }: {
    allowRemote: boolean;
    cidUrls: Record<string, string>;
    dark?: boolean;
    headStyles?: boolean;
    knownUrls?: ReadonlySet<string>;
  },
): SanitizedMail => {
  // let: DOMPurify meldet Elemente und Attribute nur über Hooks, die nichts zurückgeben; gezählt
  // werden kann allein von dort aus, über diesen einen Aufruf hinweg.
  let blockedImages = 0;
  const purify = DOMPurify();
  purify.addHook("afterSanitizeElements", (node) => {
    if ((node as Element).localName !== "style") return;
    if (!allowRemote) {
      const { css, blocked } = cleanCss(node.textContent ?? "", {
        allowRemote,
        cidUrls,
        rules: true,
      });
      node.textContent = css;
      blockedImages += blocked;
    }
    if (dark) node.textContent = darkStylesheet(node.textContent ?? "");
  });
  purify.addHook("afterSanitizeAttributes", (node) => {
    const element = node as Element;
    // SVG's `<a>` ignores `<base target>` and would navigate the frame itself.
    if (isLink(element)) {
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    }
    for (const attribute of LOADING_ATTRIBUTES) {
      const value = element.getAttribute?.(attribute);
      if (!value || (attribute.endsWith("href") && isLink(element))) continue;
      if (attribute.endsWith("href") && !isSvg(element)) {
        element.removeAttribute(attribute);
        continue;
      }
      if (value.startsWith("cid:")) {
        const url = lookup(cidUrls, cidOfUrl(value));
        if (url) element.setAttribute(attribute, url);
        else element.removeAttribute(attribute);
      } else if (!allowRemote && !isLocalUrl(value) && !knownUrls.has(value)) {
        element.removeAttribute(attribute);
        blockedImages++;
      }
    }
    // CSS images: `style`, and while blocked any attribute read as CSS (SVG's fill, mask, …).
    // Once remote content is allowed, the others stay as they were.
    for (const { name, value } of [...(element.attributes ?? [])]) {
      if (name !== "style" && (allowRemote || !isCss(name))) continue;
      const { css, blocked } = cleanCss(value, { allowRemote, cidUrls, knownUrls });
      if (css !== value) element.setAttribute(name, css);
      blockedImages += blocked;
    }
    if (dark) darkenColors(element);
  });
  const clean = purify.sanitize(headStyles ? withHeadStyles(html) : html, {
    WHOLE_DOCUMENT: false,
    // Parsed as a document, a leading `<style>` would go to the head again and be lost.
    FORCE_BODY: headStyles,
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: ["srcset"],
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ADD_ATTR: ["target"],
  });
  return { html: clean, blockedImages };
};

/**
 * What the mail document may fetch: inline styles, `data:` and the `blob:` URLs of inline images;
 * remote images, media, fonts and stylesheets only once they are allowed. A second line behind
 * `sanitizeMailHtml`, for whatever its cleaning misses (a `<meta>` CSP also holds in a srcdoc);
 * the reading pane and the printed page (print.ts) carry it.
 */
export const mailPolicy = (allowRemote: boolean) => {
  const remote = allowRemote ? " https: http:" : "";
  return [
    "default-src 'none'",
    `style-src 'unsafe-inline'${remote}`,
    `img-src data: blob:${remote}`,
    `media-src data: blob:${remote}`,
    `font-src data:${remote}`,
  ].join("; ");
};

/**
 * The document shown inside the sandboxed iframe of the reading pane. The body is a flow root so
 * the last paragraph's margin stays inside it: mail-body.tsx fits the frame to body.scrollHeight,
 * and a margin sticking out would give the frame its own scrollbar. Its height is held to the
 * content inline, which beats the mail's `!important`: newsletters set `html, body { height:
 * 100% }`, and a body as high as the frame would grow it on every fit, without end. A pinch
 * starts in the frame's own document, so it gets the page's `touch-action` (styles.css) too.
 */
export const mailDocument = (
  body: string,
  dark: boolean,
  allowRemote = false,
): string => `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${mailPolicy(allowRemote)}">
<base target="_blank">
<style>
  html { color-scheme: ${dark ? "dark" : "light"}; touch-action: pan-x pan-y; }
  body { margin: 0; display: flow-root; font: 15px/1.65 "Geist Variable", system-ui, sans-serif; color: ${dark ? "#fafafa" : "#09090b"}; background: transparent; overflow-wrap: anywhere; }
  p { margin: 0 0 0.9em; }
  /* Outlook writes every line as such a paragraph and sets their margin to 0 in a <style> that
     forwarding (Gmail) drops: with the margin above, each line would stand apart. */
  .MsoNormal { margin: 0; }
  img { max-width: 100%; height: auto; }
  a { color: ${dark ? "#60a5fa" : "#2563eb"}; }
  blockquote { margin: 0.5em 0; padding-left: 12px; border-left: 2px solid ${dark ? "#3f3f46" : "#e4e4e7"}; color: ${dark ? "#a1a1aa" : "#52525b"}; }
  table { max-width: 100%; }
  pre { white-space: pre-wrap; }
</style></head><body style="height: auto !important; min-height: 0 !important">${body}</body></html>`;

/**
 * How a suspicious link (link-check.ts) looks in the reading pane: underlined dashed in --danger,
 * an image in it outlined, no long-press preview on iOS. components/link-guard.tsx sets it
 * inline with `!important`, which no style of the mail outranks.
 */
export const linkWarningStyle = (dark: boolean) => {
  const danger = dark ? "#f87171" : "#b91c1c";
  return {
    link: {
      "text-decoration": `underline dashed ${danger}`,
      "text-underline-offset": "2px",
      "-webkit-touch-callout": "none",
    },
    image: { outline: `2px dashed ${danger}`, "outline-offset": "2px" },
  };
};

/** Visible text of an HTML fragment, for the text/plain part of a sent mail. */
export const htmlToText = (html: string): string => {
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]+>/g, "");
  // Parsed into a document of its own, which loads and runs nothing: an element of the page's
  // document would load an <img> and fire its onerror even without being attached.
  // A table row on a line, its cells apart by tabs (the paragraph a cell holds ends no line).
  const parsed = new DOMParser().parseFromString(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>(\s*)<\/(td|th)>/gi, "</$2>")
      .replace(/<\/(td|th)>/gi, "</$1>\t")
      .replace(/<\/tr>/gi, "</tr>\n")
      .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, "</$1>\n"),
    "text/html",
  );
  return (parsed.body.textContent ?? "")
    .replace(/\t+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

/** The original below a reply, as an HTML quote. */
export const quoteHtml = (header: string, originalHtml: string): string =>
  `<p></p><p>${escapeHtml(header)}</p><blockquote>${originalHtml}</blockquote>`;

/**
 * The paragraphs of a quote and of a list go out without a gap above and below, as the composer
 * shows them: the quoted mail brings its blank lines along, and the reader's default gap would
 * double every line break and set every list item a line apart. A paragraph's indent stays.
 */
export const unspacedParagraphs = (html: string): string => {
  if (typeof DOMParser === "undefined" || !/<blockquote|<li/.test(html)) return html;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const p of parsed.body.querySelectorAll<HTMLElement>("blockquote p, li > p")) {
    p.style.marginTop = "0";
    p.style.marginBottom = "0";
  }
  return parsed.body.innerHTML;
};
