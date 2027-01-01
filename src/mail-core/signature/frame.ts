/**
 * Eine HTML-Signatur, wie der Empfänger sie sieht: in einem Shadow DOM, damit weder die Stile der App
 * sie ändern noch ihre die App, und auf Weiß wie Papier, weil ihre Farben dafür gewählt sind.
 * `contain` hält auch `position: fixed` in ihrem Rahmen. Dunkel steht sie da wie in einer gelesenen
 * Mail im dunklen Design, mit derselben Umrechnung der Farben (sanitizeMailHtml in lib/html.ts).
 */
import { sanitizeMailHtml } from "@/lib/html";
import { cleanSignature } from "@/lib/signature-html";

const STYLE = `
  :host { all: initial; display: block; contain: content; overflow-x: auto; background: #fff; }
  signature-paper { display: block; padding: 8px; font: 15px/1.6 system-ui, sans-serif; color: #09090b; overflow-wrap: anywhere; }
  img { max-width: 100%; }
`;

/**
 * Grund, Text, Links und Zitate wie in der Leseansicht (mailDocument in lib/html.ts, `--bg` in styles.css).
 * Nichts davon lässt sich markieren: Kopiert kämen die umgerechneten Farben in eine Signatur.
 */
const DARK_STYLE = `
  :host { color-scheme: dark; background: #09090b; }
  signature-paper { color: #fafafa; }
  signature-paper, signature-paper * { -webkit-user-select: none !important; user-select: none !important; }
  a { color: #60a5fa; }
  blockquote { color: #a1a1aa; }
`;

const darkened = (html: string) =>
  // Bilder aus dem Internet zeigt auch die helle Vorschau.
  sanitizeMailHtml(html, { allowRemote: true, cidUrls: {}, dark: true }).html;

/** Zeigt `html` in `host`; ein Klick auf einen Link darin verlässt die App nicht. */
export const showSignature = (host: HTMLElement, html: string, dark = false): void => {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = dark ? STYLE + DARK_STYLE : STYLE;
  // Ein eigener Name, den keine Signatur trägt: `div` träfe auch ihre Blöcke, die dann anders
  // aussähen als beim Empfänger.
  const content = document.createElement("signature-paper");
  const clean = cleanSignature(html);
  content.innerHTML = dark ? darkened(clean) : clean;
  for (const link of content.querySelectorAll("a, area")) {
    link.addEventListener("click", (event) => event.preventDefault());
  }
  // Was hier nichts tut, ist auch kein Halt für Tab: Vom Text geht es weiter zu „Senden“.
  for (const stop of content.querySelectorAll<HTMLElement>("a, area, [tabindex]"))
    stop.tabIndex = -1;
  root.replaceChildren(style, content);
};
