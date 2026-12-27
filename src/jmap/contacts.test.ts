import { describe, expect, it } from "vitest";
import { birthdaysBetween } from "@/lib/birthdays";
import { contactPhoto, fullName } from "@/lib/jscontact";
import { type JmapClient, jmapError } from "./client";
import { createContacts, listContacts, parseVCards } from "./contacts";

/**
 * Stalwart 1.0.1 as checked against a running server: ContactCard/get gives a stored photo as a
 * blobId (crates/jmap/src/contact/get.rs, EmbeddedBlobIds), Blob/get its bytes under another id.
 */
const JPEG = "/9j/4AAQSkZJRgABAQ==";
const stalwart = {
  call: async (method: string) => {
    if (method === "ContactCard/query") return { ids: ["c1", "c2"] };
    return {
      list: [
        { id: "c1", media: { p1: { kind: "photo", blobId: "b1", mediaType: "image/jpeg" } } },
        { id: "c2", media: { l1: { kind: "logo", uri: "https://example.test/logo.png" } } },
      ],
    };
  },
  request: async (calls: [string, Record<string, unknown>, string][]) =>
    calls.map(([, args, id]) => [
      "Blob/get",
      {
        list: (args.ids as string[]).map((blobId) => ({ id: `${blobId}x`, "data:asBase64": JPEG })),
        notFound: [],
      },
      id,
    ]),
} as unknown as JmapClient;

describe("listContacts", () => {
  it("brings a photo Stalwart 1.0 keeps as a blob back into the card", async () => {
    const [withPhoto, withLogo] = await listContacts(stalwart, "a", "book");
    expect(contactPhoto(withPhoto!)).toBe(`data:image/jpeg;base64,${JPEG}`);
    expect(withPhoto!.media!.p1).not.toHaveProperty("blobId");
    expect(withLogo!.media).toEqual({
      l1: { kind: "logo", uri: "https://example.test/logo.png" },
    });
  });

  it("still lists the cards of a shared book whose photos Blob/get refuses", async () => {
    // Stalwart 1.0.1, as checked against a running server: Blob/get in an account shared by a
    // colleague answers accountNotSupportedByMethod; the client throws on a method-level error.
    const shared = {
      ...stalwart,
      request: async () => {
        throw jmapError("The account does not support this method", "accountNotSupportedByMethod");
      },
    } as unknown as JmapClient;
    const cards = await listContacts(shared, "a", "book");
    expect(cards.map((card) => card.id)).toEqual(["c1", "c2"]);
    expect(contactPhoto(cards[0]!)).toBeUndefined();
  });
});

describe("parseVCards", () => {
  const parser = (wrap: (card: object) => unknown) =>
    ({
      request: async () => [
        ["Blob/upload", { created: { v0: { id: "b0" }, v1: { id: "b1" } } }, "u"],
        ["ContactCard/parse", { parsed: { b0: wrap({ uid: "erika" }) }, notParsable: ["b1"] }, "p"],
      ],
    }) as unknown as JmapClient;

  it("reads the list of cards per blob that Stalwart 1.2 answers", async () => {
    const cards = await parseVCards(
      parser((card) => [card]),
      "a",
      ["erika", "kaputt"],
    );
    expect(cards).toEqual([{ uid: "erika" }, null]);
  });

  it("still reads the single card of earlier versions", async () => {
    const cards = await parseVCards(
      parser((card) => card),
      "a",
      ["erika", "kaputt"],
    );
    expect(cards).toEqual([{ uid: "erika" }, null]);
  });
});

describe("createContacts", () => {
  it("creates 500 cards per call and counts what the server created over all calls", async () => {
    const pages: number[] = [];
    const client = {
      call: async (_method: string, args: { create: Record<string, unknown> }) => {
        const ids = Object.keys(args.create);
        pages.push(ids.length);
        return { created: Object.fromEntries(ids.map((id) => [id, { id: `s-${id}` }])) };
      },
    } as unknown as JmapClient;
    const cards = Array.from({ length: 501 }, (_, index) => ({ uid: `u${index}` }));
    expect(await createContacts(client, "a", "book", cards)).toBe(501);
    expect(pages).toEqual([500, 1]);
  });
});

/** Karten, in denen fast jedes Feld eine andere Form hat als in RFC 9553, und was davon bleibt. */
const STORED = [
  { id: "c1", name: 5, emails: { a: null, b: { address: 5 }, c: { address: "p@x.example" } } },
  { id: "c2", name: { full: { a: 1 }, components: 5 }, organizations: { a: { name: "X GmbH" } } },
  { id: "c3", anniversaries: { a: { kind: "birth", date: 5 } }, media: { a: 5 }, members: 5 },
];
const READ = [
  { id: "c1", emails: { c: { address: "p@x.example" } } },
  { id: "c2", name: {}, organizations: { a: { name: "X GmbH" } } },
  { id: "c3", anniversaries: { a: { kind: "birth" } }, media: {} },
];

describe("Felder in anderer Form", () => {
  it("gelten in den Kontakten als nicht angegeben", async () => {
    const client = {
      call: async (method: string) =>
        method === "ContactCard/query" ? { ids: ["c1", "c2", "c3"] } : { list: STORED },
    } as unknown as JmapClient;
    const cards = await listContacts(client, "a", "book");
    expect(cards).toEqual(READ);
    expect(cards.map(fullName)).toEqual(["p@x.example", "X GmbH", "—"]);
    const all = cards.map((card) => ({ ...card, accountId: "a" }));
    expect(birthdaysBetween(all, "2026-01-01", "2026-12-31")).toEqual([]);
  });

  it("gelten in einer Datei als nicht angegeben", async () => {
    const client = {
      request: async () => [
        ["Blob/upload", { created: { v0: { id: "b0" }, v1: { id: "b1" } } }, "u"],
        ["ContactCard/parse", { parsed: { b0: [STORED[0]], b1: STORED[2] } }, "p"],
      ],
    } as unknown as JmapClient;
    expect(await parseVCards(client, "a", ["eins", "zwei"])).toEqual([READ[0], READ[2]]);
  });
});
