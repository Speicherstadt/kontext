/**
 * The own addresses of a mailbox and which of them a mail went to. A company with two domains gives
 * a person one mailbox with an address in each (Stalwart: the main address and aliases); the list
 * shows which one a mail came to, and an answer goes out from it.
 */
import type { EmailAddress } from "@/model/jmap";

/**
 * The address without its subaddress: "tristan+shop@firma.de" is "tristan@firma.de" (RFC 5233;
 * Stalwart delivers it to the same mailbox).
 */
export const baseAddress = (email: string): string => {
  const clean = email.trim().replace(/^<|>$/g, "").toLowerCase();
  const at = clean.lastIndexOf("@");
  if (at < 0) return clean;
  const local = clean.slice(0, at);
  const plus = local.indexOf("+");
  return `${plus > 0 ? local.slice(0, plus) : local}${clean.slice(at)}`;
};

/**
 * The addresses mail to a mailbox arrives at, its main address first. Stalwart keeps one identity
 * per address of the account (crates/jmap/src/identity/get.rs); a person's identities also hold the
 * addresses of the shared mailboxes they belong to, which are not theirs (`others`).
 */
export const mailboxAddresses = (
  main: string,
  identities: { email: string }[],
  others: string[],
): string[] => {
  const foreign = new Set(others.map(baseAddress));
  const addresses = [main, ...identities.map((identity) => identity.email)]
    .map(baseAddress)
    .filter((address) => address.includes("@") && !address.includes("*"))
    .filter((address) => !foreign.has(address));
  return [...new Set(addresses)];
};

/** What a mail says about whom it went to; Delivered-To as JMAP lists it, topmost first. */
export type Addressed = {
  to?: EmailAddress[] | null;
  cc?: EmailAddress[] | null;
  "header:Delivered-To:asText:all"?: string[] | null;
};

/** The first of `found` that is an own address; the main one if it is among them. */
const ownAmong = (found: string[], addresses: string[]): string | null => {
  const hits = found.map(baseAddress).filter((address) => addresses.includes(address));
  if (!hits.length) return null;
  return hits.includes(addresses[0]!) ? addresses[0]! : hits[0]!;
};

/**
 * Which own address the mail went to: one in To or Cc; else, sent by Bcc or through a list, the one
 * Stalwart wrote into Delivered-To on delivery (crates/email/src/message/ingest.rs,
 * `addDeliveredToHeader`, on by default). Null if none of them is an own address.
 */
export const addressedTo = (email: Addressed, addresses: string[]): string | null => {
  const own = addresses.map(baseAddress);
  const visible = [...(email.to ?? []), ...(email.cc ?? [])].map((address) => address.email);
  return (
    ownAmong(visible, own) ?? ownAmong(email["header:Delivered-To:asText:all"] ?? [], own) ?? null
  );
};

/**
 * The badge of a row: the own address the mail went to, if the mailbox has more than one and it is
 * not the main address (most mails go there; a badge on each would only be noise).
 */
export const addressBadge = (email: Addressed, addresses: string[]): string | null => {
  if (addresses.length < 2) return null;
  const address = addressedTo(email, addresses);
  return address && address !== baseAddress(addresses[0]!) ? address : null;
};

/**
 * Die Adressen, die `addressBadge` für ein Postfach nimmt: seine eigenen, beim eigenen Postfach der
 * Person auch die der weiteren Postfächer (Gmail, GMX, …), die hineingeholt werden (#570). Sie sind
 * keine Identitäten in Stalwart; nur das Abzeichen zählt sie, nicht der Name in der Seitenleiste
 * und nicht der Absender einer Antwort. Leer, solange die eigenen leer sind: Sonst gälte das erste
 * weitere Postfach als Hauptadresse.
 */
export const badgeAddresses = (own: string[], isPersonal: boolean, external: string[]): string[] =>
  isPersonal && own.length ? [...new Set([...own, ...external.map(baseAddress)])] : own;

/**
 * How the sidebar and the lists name a mailbox. A shared one by its full address, as everywhere
 * (#23, #56); the own one too, unless it has several addresses: then the address would hide the
 * others, and the person's name stands for all of them.
 */
export const mailboxLabel = (
  account: { name: string; isPersonal: boolean },
  addresses: string[],
  personName: string | undefined,
): string =>
  account.isPersonal && addresses.length > 1 && personName?.trim()
    ? personName.trim()
    : account.name;

/** The identity to answer or forward from: the one of the own address the mail went to. */
export const addressedIdentity = <I extends { email: string }>(
  identities: I[],
  email: Addressed,
  addresses: string[],
): I | null => {
  const address = addressedTo(email, addresses);
  return address
    ? (identities.find((identity) => baseAddress(identity.email) === address) ?? null)
    : null;
};
