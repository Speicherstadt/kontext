/**
 * Wen die Schnellantwort unter einer Mail nennt: das Ziel, an das „Antworten“ wirklich geht
 * (`replyRecipients`: Reply-To, sonst der Absender, bei einer eigenen Mail deren Empfänger). Liegt
 * eine Absender-Warnung vor (sender-check.ts, jede Art), die Adresse statt des Namens: Den Namen
 * wählt der Absender, und genau ihn kann eine Fälschung tragen.
 */
import type { EmailAddress } from "@/model/jmap";
import { replyRecipients, sameAddress } from "./addresses";
import { asciiDomain, domainOf } from "./external-hint";
import { firstName } from "./format";
import type { SenderWarning } from "./sender-check";

export type ReplyTarget = { kind: "name"; name: string } | { kind: "address"; address: string };

type Original = Parameters<typeof replyRecipients>[0];

export const replyTarget = (
  original: Original,
  myAddresses: string[],
  warnings: SenderWarning[],
): ReplyTarget => {
  const { to } = replyRecipients(original, myAddresses, false);
  if (warnings.length === 0) return { kind: "name", name: firstName(to[0]) };
  // Bei mehreren Zielen das, vor dem gewarnt wird, nicht einfach das erste: Ein Reply-To mit der
  // echten Adresse vorn und der fremden dahinter darf den Knopf nicht harmlos aussehen lassen.
  const warned = (address: EmailAddress) =>
    warnings.some(
      (warning) =>
        (warning.kind === "replyTo" && sameAddress(warning.replyTo, address.email)) ||
        (warning.kind === "lookalike" && asciiDomain(domainOf(address.email)) === warning.domain),
    );
  return { kind: "address", address: (to.find(warned) ?? to[0])?.email ?? "" };
};
