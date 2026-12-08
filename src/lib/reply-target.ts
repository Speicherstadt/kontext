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
