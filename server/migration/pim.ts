/**
 * Adding moved contacts and appointments to an account, whatever they came from (vCard,
 * iCalendar, Microsoft Graph): into the default address book or calendar, skipping what is already
 * there (same name and first address; same UID), in batches of 500.
 */
import { prepareEvent } from "../../src/lib/ics-import";
import type { Importer } from "./importer";
import { cardKey, prepareCard } from "./items";

const CREATE_BATCH = 500;

export const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, i * size + size),
  );

type Item = Record<string, unknown>;

/** Was noch nicht da ist, jeder Schlüssel einmal (das erste zählt); `skipped`: was wegfällt. */
const withoutKnown = <T>(items: T[], keyOf: (item: T) => string, known: Iterable<string>) => {
  const seen = new Set(known);
  const fresh = items.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { fresh, skipped: items.length - fresh.length };
};

const keyOfCard = (card: Item) => cardKey(card as Parameters<typeof cardKey>[0]);

/** Die Kontakte, die das Konto noch nicht hat, fertig zum Anlegen im Standard-Adressbuch. */
export const newCards = async (importer: Importer, accountId: string, cards: Item[]) => {
  if (!cards.length) return { fresh: [], skipped: 0 };
  const known = (await importer.contacts.known(accountId)).map(keyOfCard);
  const bookId = await importer.contacts.defaultBook(accountId);
  const { fresh, skipped } = withoutKnown(cards, keyOfCard, known);
  return { fresh: fresh.map((card) => prepareCard(card, bookId)), skipped };
};

/** Die Termine, die das Konto noch nicht hat, fertig zum Anlegen im Standard-Kalender. */
export const newEvents = async (
  importer: Importer,
  accountId: string,
  events: { event: Item; uid: string }[],
) => {
  if (!events.length) return { fresh: [], skipped: 0 };
  const known = await importer.events.knownUids(accountId);
  const calendarId = await importer.events.defaultCalendar(accountId);
  const { fresh, skipped } = withoutKnown(events, ({ uid }) => uid, known);
  return { fresh: fresh.map(({ event, uid }) => prepareEvent(event, calendarId, uid)), skipped };
};

/** Legt an, was `newCards` oder `newEvents` gibt; `created` bekommt nach je 500 deren Zahlen. */
export const createInPages = async (
  create: (page: Item[]) => Promise<{ imported: number }>,
  items: Item[],
  created: (counted: { imported: number; failed: number }) => Promise<void>,
): Promise<void> => {
  for (const page of chunks(items, CREATE_BATCH)) {
    const { imported } = await create(page);
    await created({ imported, failed: page.length - imported });
  }
};
