/**
 * Die Signatur im Text einer Mail. Beide Arten tragen ein Kennzeichen, an dem der Composer sie
 * wiederfindet, auch in Antworten und Entwürfen: eine aus dem Editor (mail-core/signature/text.ts)
 * und eine aus dem HTML-Quelltext (mail-core/signature/block.ts).
 */
import { words } from "./attachment-reminder";
import { htmlToText } from "./html";
import { HTML_MARK, isHtmlSignature, TEXT_MARK } from "./signature-html";

/** Die Signatur eines Absenders, wie sie in der Mail steht; ohne Signatur leer. */
export const inMail = (signature: string): string =>
  !signature || isHtmlSignature(signature) ? signature : `<div ${TEXT_MARK}="">${signature}</div>`;

const linesOf = (html: string): string[] => htmlToText(html).split("\n").map(words).filter(Boolean);

/**
 * Der Text der Mail ohne ihre Signatur, oder null, wenn keine gekennzeichnet ist (ein älterer
 * Entwurf). Was jemand in sie hineingeschrieben hat, zählt weiter als Text: Aus einer geänderten
 * gehen nur die Zeilen weg, die in einer der Signaturen `known` stehen.
 */
export const withoutSignature = (html: string, known: string[]): string | null => {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const marked = [...body.querySelectorAll(`[${HTML_MARK}], [${TEXT_MARK}]`)];
  if (!marked.length) return null;
  const signed = new Set(known.flatMap(linesOf));
  for (const signature of marked) {
    // Den geschlossenen Block kann niemand ändern.
    const lines = signature.hasAttribute(HTML_MARK) ? [] : linesOf(signature.innerHTML);
    const written = lines.filter((line) => !signed.has(line));
    signature.replaceWith(
      ...written.map((line) => {
        const paragraph = body.ownerDocument.createElement("p");
        paragraph.textContent = line;
        return paragraph;
      }),
    );
  }
  return body.innerHTML;
};
