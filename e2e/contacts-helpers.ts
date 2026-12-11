/** Kontakte für die Tests direkt auf dem Server anlegen und wieder wegräumen (Jonas' Adressbuch). */
import { createContact, deleteContact, listAddressBooks, listContacts } from "../src/jmap/contacts";
import { jmapAs, personalAccountId } from "./helpers";

/** Das Standard-Adressbuch von Jonas. */
const jonasBook = async () => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const book = (await listAddressBooks(client, accountId)).find((b) => b.isDefault)!;
  return { client, accountId, book };
};

export const addContacts = async (cards: Record<string, unknown>[]) => {
  const { client, accountId, book } = await jonasBook();
  for (const card of cards) await createContact(client, accountId, book.id, card);
};

export const named = (given: string, surname: string) => ({
  name: {
    components: [
      { kind: "given", value: given },
      { kind: "surname", value: surname },
    ],
    isOrdered: true,
  },
});

/** Die Karten in Jonas' Standard-Adressbuch, wie der Server sie hat. */
export const jonasCards = async () => {
  const { client, accountId, book } = await jonasBook();
  return { client, accountId, cards: await listContacts(client, accountId, book.id) };
};

/** Räumt weg, was ein Test hinterlassen hat, damit parallele Tests die Kontakte der Demo sehen. */
export const removeCards = async (match: string) => {
  const { client, accountId, cards } = await jonasCards();
  for (const card of cards.filter((c) => JSON.stringify(c.name).includes(match)))
    await deleteContact(client, accountId, card.id);
};
