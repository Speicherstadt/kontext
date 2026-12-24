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

const picturesOf = (root: ParentNode) => [...root.querySelectorAll("img")];

const linesOf = (html: string): string[] => htmlToText(html).split("\n").map(words).filter(Boolean);

/**
 * Der Text der Mail ohne ihre Signatur, oder null, wenn keine gekennzeichnet ist (ein älterer
 * Entwurf). Was jemand in sie hineingeschrieben oder als Bild eingefügt hat, zählt weiter als Text:
 * Aus einer geänderten gehen nur die Zeilen und Bilder weg, die in einer der Signaturen `known`
 * stehen. Ein Bild ist am Alternativtext zu erkennen, seine Adresse ändert sich mit jedem Öffnen.
 */
export const withoutSignature = (html: string, known: string[]): string | null => {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const marked = [...body.querySelectorAll(`[${HTML_MARK}], [${TEXT_MARK}]`)];
  if (!marked.length) return null;
  const signed = new Set(known.flatMap(linesOf));
  const logos = new Set(
    known
      .flatMap((html) => picturesOf(new DOMParser().parseFromString(html, "text/html")))
      .map(({ alt }) => alt),
  );
  for (const signature of marked) {
    // Den geschlossenen Block kann niemand ändern.
    const closed = signature.hasAttribute(HTML_MARK);
    const lines = closed ? [] : linesOf(signature.innerHTML);
    const pictures = closed ? [] : picturesOf(signature).filter(({ alt }) => !logos.has(alt));
    const written = lines.filter((line) => !signed.has(line));
    signature.replaceWith(
      ...written.map((line) => {
        const paragraph = body.ownerDocument.createElement("p");
        paragraph.textContent = line;
        return paragraph;
      }),
      ...pictures,
    );
  }
  return body.innerHTML;
};
