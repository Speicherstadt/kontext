/**
 * Hinweis „Erster Kontakt“: a mail from outside whose sender nobody here knows and with whom the
 * account has had no mail before. Which mails to ask the server about, and how; pure. The asking
 * itself is jmap/first-contact.ts, the hook mail-core/first-contact.ts.
 */
import type { EmailAddress, EmailSummary } from "@/model/jmap";

export type FirstContactMail = {
  accountId: string;
  id: string;
  receivedAt: string;
  from: EmailAddress[] | null;
  /** Topmost first (JMAP `header:Authentication-Results:asText:all`), as lib/sender-check.ts. */
  authenticationResults: string[] | null | undefined;
};

/** A mail of the list as asked about. */
export const listedMail = (
  accountId: string,
  email: Pick<
    EmailSummary,
    "id" | "receivedAt" | "from" | "header:Authentication-Results:asText:all"
  >,
): FirstContactMail => ({
  accountId,
  id: email.id,
  receivedAt: email.receivedAt,
  from: email.from,
  authenticationResults: email["header:Authentication-Results:asText:all"],
});

/** One question to the server: had this account a mail with `address` before `before`? */
export type FirstContactAsk = {
  accountId: string;
  /** The mail the answer is about. */
  emailId: string;
  address: string;
  before: string;
  /** The account's spam folder: a mail that lies only there is no contact. */
  junkId?: string;
};

/**
 * The sender to ask about, lower case, or undefined. Only a mail from outside: Stalwart writes
 * Authentication-Results on top of a mail only when it comes in from the internet (see
 * lib/sender-check.ts); a colleague's or an imported mail has none. Never a colleague, an own
 * address or someone in an address book (`known`). An address with a quote is left out: the
 * query matches the address in quotes (`earlierMailsFilter`).
 */
export const firstContactSender = (
  email: Pick<FirstContactMail, "from" | "authenticationResults">,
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
export const firstContactAsks = (
  mails: FirstContactMail[],
  known: (address: string) => boolean,
): FirstContactAsk[] => {
  const oldest = new Map<string, FirstContactAsk>();
  for (const mail of mails) {
    const address = firstContactSender(mail, known);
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
