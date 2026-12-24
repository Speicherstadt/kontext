/**
 * Was beim Einfügen in den HTML-Quelltext einer Signatur ankommt: Kopierter Quelltext bleibt Text,
 * eine sichtbare Signatur (aus einer Mail, aus Word) kommt mit Layout und Bildern als ihr HTML. Das
 * Textfeld nähme sonst nur ihren bloßen Text. Rein, bis auf das Lesen in einem eigenen Dokument.
 */

/** Ein Tag im Text selbst; `<info@weber.test>` ist keines. */
const TAG = /<\/?[a-z][a-z0-9]*(\s[^<>]*)?\/?>/i;

/** Nur Hülle der Zwischenablage; mit einem `<style>` (Word, Outlook) bleibt das ganze Dokument. */
const unwrapped = (html: string): string => {
  const bare = html.replace(/<!--(Start|End)Fragment-->/g, "").replace(/<meta\b[^>]*>/gi, "");
  return (
    /<style\b/i.test(bare) ? bare : bare.replace(/<\/?(html|head|body)\b[^>]*>/gi, "")
  ).trim();
};

/** Das HTML für den Quelltext; null, wenn der bloße Text gemeint ist. */
export const pastedSource = (html: string, text: string): string | null => {
  if (!html.trim() || TAG.test(text)) return null;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  // Ein einzelnes Wort aus einer Webseite gehört ohne deren Schrift in den Satz.
  const formatted = body.querySelector("img, table") !== null || text.trim().includes("\n");
  return formatted ? unwrapped(html) : null;
};
