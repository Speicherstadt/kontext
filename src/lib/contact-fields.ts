/**
 * Kontaktkarten aus Stalwart in der Form, die `ContactCard` (jscontact.ts, RFC 9553) verspricht.
 * Stalwart prüft nicht jedes Feld, das ein anderes Programm geschrieben hat, und gibt es so
 * zurück; ein Feld in anderer Form gilt hier als nicht angegeben. Felder, die Kontext nicht kennt,
 * und alles Gültige bleiben, wie sie sind, damit ein Import sie behält. Rein.
 */
import { count, flag, list, map, object, type Shape, single, text } from "./shape";

const flags = map(flag);

/** `kind` und `value` sind Pflicht (RFC 9553 §2.2.1.2, §2.5.1.2). */
const components = list(object({ kind: text, value: text }, ["kind", "value"]));

/** Ein Jahr mit höchstens vier Stellen, wie in einer vCard (RFC 6350 §4.3.1). */
const year = single(
  (value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 9999,
);

/** Ein PartialDate oder ein Timestamp (§2.8.1); welches, sagt sein Inhalt. */
const date = object({ year, month: count, day: count, utc: text });

/** Einträge, die Kontext nicht liest, nur beim Zusammenführen zweier Karten übernimmt. */
const entries = map(object({}));

const CARD_FIELDS: Record<string, Shape> = {
  uid: text,
  addressBookIds: flags,
  kind: text,
  name: object({ full: text, components, isOrdered: flag }),
  organizations: map(object({ name: text, units: list(object({ name: text }, ["name"])) })),
  titles: map(object({ name: text, kind: text }, ["name"])),
  emails: map(object({ address: text, contexts: flags, pref: count }, ["address"])),
  phones: map(object({ number: text, features: flags, contexts: flags, pref: count }, ["number"])),
  addresses: map(object({ components, full: text, countryCode: text, contexts: flags })),
  notes: map(object({ note: text }, ["note"])),
  links: map(object({ uri: text, kind: text, label: text }, ["uri"])),
  media: map(object({ kind: text, uri: text, blobId: text, mediaType: text, pref: count })),
  // Ohne `date`, wenn die Karte nur den Ort kennt (vCard BIRTHPLACE, RFC 9555 §2.5.1).
  anniversaries: map(object({ kind: text, date })),
  members: flags,
  updated: text,
  keywords: flags,
  relatedTo: entries,
  calendars: entries,
  cryptoKeys: entries,
  directories: entries,
  nicknames: entries,
  onlineServices: entries,
  personalInfo: entries,
  preferredLanguages: entries,
  schedulingAddresses: entries,
};

const card = object(CARD_FIELDS);

/** Die Karte mit den Feldern, die ihre Form haben; dieselbe, wenn alle sie haben. */
export const contactFields = <T extends object>(entry: T): T => card.read(entry) as T;
