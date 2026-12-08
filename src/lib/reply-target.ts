/**
 * Wen die Schnellantwort unter einer Mail nennt: das Ziel, an das „Antworten“ wirklich geht
 * (`replyRecipients`: Reply-To, sonst der Absender, bei einer eigenen Mail deren Empfänger). Liegt
 * eine Absender-Warnung vor (sender-check.ts, jede Art), die Adresse statt des Namens: Den Namen
 * wählt der Absender, und genau ihn kann eine Fälschung tragen.
 */
import type { EmailAddress } from "@/model/jmap";
import { replyRecipients } from "./addresses";
import { firstName } from "./format";
import type { SenderWarning } from "./sender-check";

export type ReplyTarget = { kind: "name"; name: string } | { kind: "address"; address: string };

type Original = Parameters<typeof replyRecipients>[0];

export const replyTarget = (
  original: Original,
  myAddresses: string[],
  warnings: SenderWarning[],
): ReplyTarget => {
  const target: EmailAddress | undefined = replyRecipients(original, myAddresses, false).to[0];
  return warnings.length > 0
    ? { kind: "address", address: target?.email ?? "" }
    : { kind: "name", name: firstName(target) };
};

/**
 * Kürzt eine Adresse auf `max` Zeichen, damit sie in den Knopf passt. Die Domain bleibt ganz, denn
 * an ihr erkennt man, wohin die Antwort geht; gekürzt wird der Teil vor dem @. Ist schon die
 * Domain zu lang, bleibt ihr Ende, wo die registrierte Domain steht („…st.konto-wechsel.example“).
 */
export const shortAddress = (address: string, max: number): string => {
  if (address.length <= max) return address;
  const at = address.lastIndexOf("@");
  const local = address.slice(0, at);
  const domain = address.slice(at + 1);
  const room = max - domain.length - 2;
  return room >= 1
    ? `${local.slice(0, room)}…@${domain}`
    : `${local.slice(0, 1)}…@…${domain.slice(-(max - 4))}`;
};
