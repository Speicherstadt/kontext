/**
 * Was das Konto mit einem Absender von außen, den hier niemand kennt, schon hatte: „Erster Kontakt“,
 * wenn es noch keine Mail mit ihm gab, und „Frühere Mails im Spam“, wenn dort schon eine ältere von
 * ihm liegt. Beides kann zusammen gelten. Welche Mails den Server etwas fragen und wie; rein. Das
 * Fragen selbst steht in jmap/sender-history.ts, der Hook in mail-core/sender-history.ts.
 */
import type { EmailAddress, EmailSummary } from "@/model/jmap";

export type SenderMail = {
  accountId: string;
  id: string;
  receivedAt: string;
  from: EmailAddress[] | null;
  /** Topmost first (JMAP `header:Authentication-Results:asText:all`), as lib/sender-check.ts. */
  authenticationResults: string[] | null | undefined;
  mailboxIds: Record<string, boolean>;
};

/** A mail of the list as asked about. */
export const listedMail = (
  accountId: string,
  email: Pick<
    EmailSummary,
    "id" | "receivedAt" | "from" | "mailboxIds" | "header:Authentication-Results:asText:all"
  >,
): SenderMail => ({
  accountId,
  id: email.id,
  receivedAt: email.receivedAt,
  from: email.from,
  mailboxIds: email.mailboxIds,
  authenticationResults: email["header:Authentication-Results:asText:all"],
});

/**
 * One question to the server: had this account a mail with `address` before `before`, and since when
 * does one from it lie in spam?
 */
export type SenderAsk = {
  accountId: string;
  /** The mail the answer is about. */
  emailId: string;
  address: string;
  before: string;
  /** The account's spam folder: a mail that lies only there is no contact. */
  junkId?: string;
};

export type SenderAnswer = {
  earlier: boolean;
  /** Eingang der ältesten Mail der Adresse im Spam. */
  spamSince: string | null;
};

/**
 * The sender to ask about, lower case, or undefined. Only a mail from outside: Stalwart writes
 * Authentication-Results on top of a mail only when it comes in from the internet (see
 * lib/sender-check.ts); a colleague's or an imported mail has none. Never a colleague, an own
 * address or someone in an address book (`known`). An address with a quote is left out: the
 * query matches the address in quotes (`earlierMailsFilter`).
 */
export const unknownSender = (
  email: Pick<SenderMail, "from" | "authenticationResults">,
  known: (address: string) => boolean,
): string | undefined => {
  if (!email.authenticationResults?.[0]) return undefined;
  const address = email.from?.[0]?.email?.trim().toLowerCase();
  if (!address?.includes("@") || address.includes('"') || known(address)) return undefined;
  return address;
};

/**
 * One question per account and sender, about the sender's oldest mail among `mails`: every later
 * one has that one before it, so none of them is a first contact.
 */
export const senderAsks = (
  mails: SenderMail[],
  known: (address: string) => boolean,
): SenderAsk[] => {
  const oldest = new Map<string, SenderAsk>();
  for (const mail of mails) {
    const address = unknownSender(mail, known);
    if (!address) continue;
    const key = `${mail.accountId}\n${address}`;
    const seen = oldest.get(key);
    if (seen && seen.before <= mail.receivedAt) continue;
    oldest.set(key, {
      accountId: mail.accountId,
      emailId: mail.id,
      address,
      before: mail.receivedAt,
    });
  }
  return [...oldest.values()];
};

/**
 * Mails from or to `address` received before `before` (RFC 8621 §4.4.1). In quotes Stalwart
 * looks for the address as one phrase, not for each of its words anywhere in the field
 * (crates/store/src/search/document.rs, `SearchFilter::has_text`): "info@kunde.example" does not
 * find "Info <post@kunde.example>". An address that holds it at word boundaries
 * ("max.anna@x.de" for "anna@x.de", Stalwart splits at every character that is no letter or
 * digit, crates/nlp/src/tokenizers/space.rs) still counts as earlier mail; the hint then stays
 * away, the quiet side. With `junkId`, a mail only in spam does not count: `inMailboxOtherThan`
 * wants a mail in at least one other folder (RFC 8621 §4.4.1); the trash still counts.
 */
export const earlierMailsFilter = (address: string, before: string, junkId?: string) => ({
  operator: "AND",
  conditions: [
    { before },
    ...(junkId ? [{ inMailboxOtherThan: [junkId] }] : []),
    {
      operator: "OR",
      conditions: ["from", "to", "cc", "bcc"].map((field) => ({ [field]: `"${address}"` })),
    },
  ],
});

/** So viele Mails im Spam liest eine Frage höchstens, die ältesten zuerst. */
export const SPAM_LIMIT = 200;

/** Mails im Spam-Ordner von einer dieser Adressen (RFC 8621 §4.4.1), die Adresse als Ganzes. */
export const spamFilter = (addresses: string[], junkId: string) => ({
  operator: "AND",
  conditions: [
    { inMailbox: junkId },
    { operator: "OR", conditions: addresses.map((address) => ({ from: `"${address}"` })) },
  ],
});

/** Seit wann eine Mail genau dieser Adresse unter den gefundenen liegt. */
export const spamSince = (
  found: Pick<EmailSummary, "from" | "receivedAt">[],
  address: string,
): string | null =>
  found
    .filter((mail) => mail.from?.some(({ email }) => email.trim().toLowerCase() === address))
    .map((mail) => mail.receivedAt)
    .sort()[0] ?? null;

/**
 * Ob schon eine ältere Mail desselben Absenders im Spam lag, als diese kam. Nicht für eine Mail, die
 * selbst dort liegt.
 */
export const hadSpamBefore = (
  mail: Pick<SenderMail, "receivedAt" | "mailboxIds">,
  { junkId, since }: { junkId?: string; since: string | null },
): boolean => Boolean(since && since < mail.receivedAt && !(junkId && mail.mailboxIds[junkId]));
