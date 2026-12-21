import { describe, expect, it } from "vitest";
import { batchesOf, syncFolder } from "./folder-sync";
import { type ImapSource, MAX_MAIL_BYTES } from "./imap-source";
import { type Importer, INLINE_LIMIT } from "./importer";
import type { SyncCounts } from "./syncs";

const head = (uid: number, size = 1000) => ({
  uid,
  messageId: `${uid}@x`,
  flags: new Set<string>(),
  internalDate: null,
  size,
});

describe("batchesOf", () => {
  it("puts at most 25 mails into a request", () => {
    const sizes = batchesOf(Array.from({ length: 60 }, (_, i) => head(i))).map((b) => b.length);
    expect(sizes).toEqual([25, 25, 10]);
  });

  it("starts a new batch before 6 MB and keeps a large mail alone", () => {
    const batches = batchesOf([head(1, 4_000_000), head(2, 3_000_000), head(3, INLINE_LIMIT + 1)]);
    expect(batches.map((b) => b.map((h) => h.uid))).toEqual([[1], [2], [3]]);
  });

  it("gives no empty batch when a large mail comes first or right after another", () => {
    const large = INLINE_LIMIT + 1;
    const batches = batchesOf([head(1, large), head(2, large), head(3), head(4, large)]);
    expect(batches.map((b) => b.map((h) => h.uid))).toEqual([[1], [2], [3], [4]]);
  });
});

describe("syncFolder", () => {
  /** `quotaAfter`: how many mails Stalwart takes before its upload quota is used up. */
  const stand = (heads: ReturnType<typeof head>[], arrives: number[], quotaAfter = Infinity) => {
    let uploaded = 0;
    const fetched: number[][] = [];
    const sent: Uint8Array[][] = [];
    const source = {
      newUids: async () => ({ uidValidity: "1", uids: heads.map((h) => h.uid) }),
      heads: async () => heads,
      sources: async (_path: string, uids: number[]) => {
        fetched.push(uids);
        return new Map(
          uids.filter((uid) => arrives.includes(uid)).map((uid) => [uid, new Uint8Array([uid])]),
        );
      },
    } as unknown as ImapSource;
    const importer = {
      addToFolders: async () => undefined,
      importMails: async (_account: string, mails: { raw: Uint8Array }[]) => {
        sent.push(mails.map((mail) => mail.raw));
        const taken = mails.map(() => uploaded++ < quotaAfter);
        return {
          imported: taken.filter(Boolean).length,
          ids: mails.map((mail, i) => (taken[i] ? `email-${mail.raw[0]}` : null)),
          deferred: taken.flatMap((ok, i) => (ok ? [] : [i])),
        };
      },
    } as unknown as Importer;
    return { source, importer, fetched, sent };
  };

  it("does not even fetch a mail the server calls too large", async () => {
    const { source, importer, fetched } = stand([head(1), head(2, MAX_MAIL_BYTES + 1)], [1, 2]);
    const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
    await syncFolder({
      importer,
      source,
      accountId: "a",
      path: "INBOX",
      mailboxId: "m",
      known: new Map(),
      counts,
      previous: undefined,
      save: async () => undefined,
    });
    expect(fetched.flat()).toEqual([1]);
    expect(counts).toMatchObject({ imported: 1, failed: 1 });
  });

  it("files every mail under its own id when one in the batch did not come", async () => {
    const { source, importer } = stand([head(1), head(2), head(3)], [1, 3]);
    const known = new Map<string, string>();
    await syncFolder({
      importer,
      source,
      accountId: "a",
      path: "INBOX",
      mailboxId: "m",
      known,
      counts: { imported: 0, added: 0, failed: 0 } as SyncCounts,
      previous: undefined,
      save: async () => undefined,
    });
    expect(Object.fromEntries(known)).toEqual({ "1@x": "email-1", "3@x": "email-3" });
  });

  it("stops at Stalwart's upload quota and keeps the state before the first mail not taken", async () => {
    const { source, importer } = stand([head(1), head(2), head(3), head(4)], [1, 2, 3, 4], 2);
    const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
    const saved: unknown[] = [];
    const result = await syncFolder({
      importer,
      source,
      accountId: "a",
      path: "INBOX",
      mailboxId: "m",
      known: new Map(),
      counts,
      previous: { uidValidity: "1", lastUid: 0 },
      save: async (state) => {
        saved.push(state);
      },
    });
    expect(result).toEqual({ state: { uidValidity: "1", lastUid: 2 }, stopped: true });
    expect(saved.at(-1)).toEqual({ uidValidity: "1", lastUid: 2 });
    // Neither imported nor failed: mails 3 and 4 come again in the next run.
    expect(counts).toMatchObject({ imported: 2, failed: 0 });
  });
});

describe("syncFolder, page by page", () => {
  /** Ein Ordner mit den UIDs 1…`count`; Kopfdaten gibt es zu jeder UID außer denen in `gone`. */
  const folder = (count: number, uidValidity = "1", gone: number[] = []) => {
    const listedAfter: number[] = [];
    const pages: number[][] = [];
    const saved: unknown[] = [];
    const source = {
      newUids: async (_path: string, after: number) => {
        listedAfter.push(after);
        const uids = Array.from({ length: count }, (_, i) => i + 1).filter((uid) => uid > after);
        return { uidValidity, uids };
      },
      heads: async (_path: string, uids: number[]) => {
        pages.push(uids);
        return uids.filter((uid) => !gone.includes(uid)).map((uid) => head(uid));
      },
      sources: async (_path: string, uids: number[]) =>
        new Map(uids.map((uid) => [uid, new Uint8Array([uid % 256])])),
    } as unknown as ImapSource;
    const importer = {
      addToFolders: async () => undefined,
      importMails: async (_account: string, mails: unknown[]) => ({
        imported: mails.length,
        ids: mails.map((_, i) => `e${i}`),
        deferred: [],
      }),
    } as unknown as Importer;
    const run = (previous: { uidValidity: string; lastUid: number } | undefined) =>
      syncFolder({
        importer,
        source,
        accountId: "a",
        path: "INBOX",
        mailboxId: "m",
        known: new Map(),
        counts: { imported: 0, added: 0, failed: 0 } as SyncCounts,
        previous,
        save: async (state) => {
          saved.push({ ...state });
        },
      });
    return { run, listedAfter, pages, saved };
  };

  it("reads the heads in pages of 200 and saves where it is after each", async () => {
    const { run, listedAfter, pages, saved } = folder(450);
    expect(await run({ uidValidity: "1", lastUid: 7 })).toEqual({
      state: { uidValidity: "1", lastUid: 450 },
      stopped: false,
    });
    expect(listedAfter).toEqual([7]);
    expect(pages.map((page) => [page[0], page.at(-1)])).toEqual([
      [8, 207],
      [208, 407],
      [408, 450],
    ]);
    expect(saved).toEqual([
      { uidValidity: "1", lastUid: 207 },
      { uidValidity: "1", lastUid: 407 },
      { uidValidity: "1", lastUid: 450 },
    ]);
  });

  it("starts over when the folder was rebuilt (new UIDVALIDITY)", async () => {
    const { run, listedAfter, pages } = folder(3, "2");
    expect(await run({ uidValidity: "1", lastUid: 2 })).toEqual({
      state: { uidValidity: "2", lastUid: 3 },
      stopped: false,
    });
    expect(listedAfter).toEqual([2, 0]);
    expect(pages).toEqual([[1, 2, 3]]);
  });

  it("stays where it was without new mail, and saves nothing", async () => {
    const { run, saved } = folder(5);
    const there = { state: { uidValidity: "1", lastUid: 5 }, stopped: false };
    expect(await run({ uidValidity: "1", lastUid: 5 })).toEqual(there);
    expect(await run(undefined)).toEqual(there);
    expect(saved).toEqual([{ uidValidity: "1", lastUid: 5 }]);
  });

  it("keeps the last UID when a page's mails are gone meanwhile", async () => {
    const { run, saved } = folder(9, "1", [8, 9]);
    expect(await run({ uidValidity: "1", lastUid: 7 })).toEqual({
      state: { uidValidity: "1", lastUid: 7 },
      stopped: false,
    });
    expect(saved).toEqual([{ uidValidity: "1", lastUid: 7 }]);
  });
});

describe("batchesOf, by size", () => {
  it("counts the bytes of each batch anew", () => {
    const batches = batchesOf([head(1, 4_000_000), head(2, 3_000_000), head(3, 2_500_000)]);
    expect(batches.map((b) => b.map((h) => h.uid))).toEqual([[1], [2, 3]]);
  });

  it("fills a batch to exactly 6 MB and has none for no mail", () => {
    const batches = batchesOf([head(1, 3_000_000), head(2, 3_000_000), head(3, 1)]);
    expect(batches.map((b) => b.map((h) => h.uid))).toEqual([[1, 2], [3]]);
    expect(batchesOf([])).toEqual([]);
  });
});
