import { describe, expect, it } from "vitest";
import { type Importer, INLINE_LIMIT, type MailToImport } from "../importer";
import { addCounts, type SyncCounts } from "../syncs";
import type { Graph } from "./graph";
import { runM365 } from "./sync";

type Message = { id: string; size: number; internetMessageId?: string; "@removed"?: object };

/** Ein Postfach mit einem Ordner "Projekte" und diesen Nachrichten; `mime` liefert `size` Bytes. */
const mailbox = (messages: Message[]) => {
  const fetched: string[] = [];
  const log: string[] = [];
  const batches: MailToImport[][] = [];
  const saves = { count: 0 };
  const graph = {
    get: async () => {
      throw new Error("404");
    },
    all: async (url: string) => {
      if (url.includes("masterCategories")) {
        return { items: [{ displayName: "Kunde", color: "preset7" }] };
      }
      if (url.endsWith("/mailFolders?$top=100")) {
        return { items: [{ id: "f1", displayName: "Projekte" }] };
      }
      if (url.includes("/messages/delta")) {
        const items = messages.map(({ size: _, ...message }) => ({
          ...message,
          isRead: message.id === "m1",
          categories: message.id === "m1" ? ["kunde", "Neu"] : [],
          receivedDateTime: "2026-03-04T05:06:07.1234567Z",
        }));
        return { items, deltaLink: "https://graph.test/delta-2" };
      }
      return { items: [] };
    },
    mime: async (_user: string, id: string) => {
      fetched.push(id);
      log.push(`fetch ${id}`);
      return new Uint8Array(messages.find((message) => message.id === id)!.size);
    },
  } as unknown as Graph;
  const importer = {
    knownMessageIds: async () => new Map([["known@x", "e0"]]),
    folders: async () => [],
    createFolder: async () => "box",
    importMails: async (_account: string, mails: MailToImport[]) => {
      batches.push([...mails]);
      log.push(`import ${mails.length}`);
      // Aus jedem Stapel von drei Mails wird eine abgelehnt.
      const imported = mails.length === 3 ? 2 : mails.length;
      return { imported, failed: [], ids: [], deferred: [] };
    },
  } as unknown as Importer;
  const state: Record<string, { deltaLink?: string }> = {};
  const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
  const run = () =>
    runM365({
      graph,
      importer,
      accountId: "a",
      user: "anna@firma.de",
      state,
      save: async (counted) => {
        Object.assign(counts, addCounts(counts, counted));
        saves.count += 1;
      },
    });
  return { run, fetched, log, batches, saves, state, counts };
};

const small = (n: number): Message => ({ id: `m${n}`, size: 10, internetMessageId: `<m${n}@x>` });

describe("runM365, the mails of a folder", () => {
  it("skips what is gone or there already, and a second copy in the same run", async () => {
    const { run, fetched, batches, state, counts } = mailbox([
      small(1),
      { id: "weg", size: 10, "@removed": { reason: "deleted" } },
      { id: "alt", size: 10, internetMessageId: "<known@x>" },
      { id: "kopie", size: 10, internetMessageId: "<m1@x>" },
      { id: "ohne", size: 10 },
    ]);
    await run();
    expect(fetched).toEqual(["m1", "ohne"]);
    expect(batches).toHaveLength(1);
    expect(batches[0]![0]).toEqual({
      raw: new Uint8Array(10),
      mailboxId: "box",
      keywords: { $seen: true },
      // Outlooks preset 7 ist blau; eine Kategorie ohne Eintrag in der Hauptliste hat keine Farbe.
      categories: [
        { name: "kunde", color: "blue" },
        { name: "Neu", color: undefined },
      ],
      receivedAt: "2026-03-04T05:06:07Z",
    });
    expect(batches[0]![1]!.keywords).toEqual({});
    expect(state).toEqual({ f1: { deltaLink: "https://graph.test/delta-2" } });
    expect(counts).toMatchObject({ imported: 2, failed: 0, contacts: 0, events: 0 });
  });

  it("sends at most 25 mails at once and saves after every batch", async () => {
    const { run, batches, saves, counts } = mailbox(Array.from({ length: 53 }, (_, n) => small(n)));
    await run();
    expect(batches.map((batch) => batch.length)).toEqual([25, 25, 3]);
    expect(counts).toMatchObject({ imported: 52, failed: 1 });
    // Drei Stapel, der Ordner, das Ende des Laufs.
    expect(saves.count).toBe(5);
  });

  it("starts a new batch before 6 MB and sends a larger mail alone, at once", async () => {
    const { run, batches } = mailbox([
      { id: "a", size: 4_000_000 },
      { id: "b", size: 2_000_000 },
      { id: "c", size: 1 },
      { id: "gross", size: INLINE_LIMIT + 1 },
      { id: "d", size: 5 },
      { id: "e", size: 6 },
    ]);
    await run();
    expect(batches.map((batch) => batch.map((mail) => mail.raw.length))).toEqual([
      [4_000_000, 2_000_000],
      [1],
      [INLINE_LIMIT + 1],
      [5, 6],
    ]);
  });

  it("hands a large mail over before it fetches the next, and sends no empty batch", async () => {
    const { run, log, saves } = mailbox([
      { id: "gross", size: INLINE_LIMIT + 1 },
      { id: "klein", size: 1 },
      { id: "riesig", size: INLINE_LIMIT + 2 },
    ]);
    await run();
    expect(log).toEqual([
      "fetch gross",
      "import 1",
      "fetch klein",
      "fetch riesig",
      "import 1",
      "import 1",
    ]);
    // Drei Stapel, der Ordner, das Ende des Laufs: ein leerer Stapel würde einmal mehr speichern.
    expect(saves.count).toBe(5);
  });
});
