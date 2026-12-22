/**
 * „Ohne Betreff senden?“: was einer Mail fehlt, bevor sie hinausgeht. Als Text zählt nur, was die
 * Person selbst geschrieben oder als Bild eingefügt hat, nicht die Signatur und nicht das Zitat.
 * Rein.
 */
import { ownText } from "./attachment-reminder";
import { FORWARD_MARKER } from "./compose";
import { outsideQuotes } from "./conversation";

export type MissingPart = "subject" | "text" | "both";

const pictureCount = (html: string) => html.match(/<img\b/gi)?.length ?? 0;

/** Eine Weiterleitung sagt auch ohne eigenen Text etwas. */
const hasText = (html: string, signature: string) => {
  const own = outsideQuotes(html);
  return (
    own.includes(FORWARD_MARKER) ||
    pictureCount(own) > pictureCount(signature) ||
    ownText(html, signature).trim() !== ""
  );
};

/** Was fehlt, oder null; mit einem Anhang (`attached`) braucht die Mail keinen Text. */
export const missingPart = (mail: {
  subject: string;
  html: string;
  /** Die Signatur des Absenders als HTML. */
  signature: string;
  attached: boolean;
}): MissingPart | null => {
  const noSubject = !mail.subject.trim();
  const noText = !mail.attached && !hasText(mail.html, mail.signature);
  if (noSubject && noText) return "both";
  if (noSubject) return "subject";
  return noText ? "text" : null;
};
