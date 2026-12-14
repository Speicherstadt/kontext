import { describe, expect, it, vi } from "vitest";
import type { Folder, Importer, MailToImport } from "../migration/importer";
import { createFetcher, QUOTA_NOTICE } from "./fetcher";
import type { ExternalAccount, ExternalStore } from "./store";

/** The provider's inbox: three new mails (UIDVALIDITY 1). */
vi.mock("../migration/imap-source", async (original) => ({
  ...(await original<typeof import("../migration/imap-source")>()),
  openImap: async () => ({
    ok: true,
    value: {
      newUids: async (_path: string, after: number) => ({
        uidValidity: "1",
        uids: [1, 2, 3].filter((uid) => uid > after),
      }),
      heads: async (_path: string, uids: number[]) =>
        uids.map((uid) => ({
          uid,
          messageId: `<${uid}@x>`,
          flags: new Set<string>(),
          internalDate: null,
          size: 10,
        })),
      sources: async (_path: string, uids: number[]) =>
        new Map(uids.map((uid) => [uid, new TextEncoder().encode(`mail ${uid}`)])),
      close: async () => {},
    },
  }),
}));

describe("fetching at Stalwart's upload quota", () => {
  it("says so, keeps the state before the first mail not taken and goes on from there", async () => {
    let account = {
      id: "x",
      accountId: "anna",
      email: "anna@gmail.test",
      status: "active",
      target: "inbox",
      folderId: null,
      state: { uidValidity: "1", lastUid: 0 },
      counts: { imported: 0, added: 0, failed: 0 },
      lastRunAt: null,
      lastError: null,
    } as unknown as ExternalAccount;
    const store = {
      get: async () => account,
      update: async (_id: string, change: Partial<ExternalAccount>) => {
        account = { ...account, ...change };
      },
    } as unknown as ExternalStore;
    let room = 1;
    const imported: string[] = [];
    const importer = {
      folders: async (): Promise<Folder[]> => [
        { id: "inbox", name: "Posteingang", parentId: null, role: "inbox" },
      ],
      knownMessageIds: async () => new Map<string, string>(),
      addToFolders: async () => undefined,
      // Stalwart takes as many as there is room for; the rest is over its upload quota.
      importMails: async (_account: string, mails: MailToImport[]) => {
        const taken = mails.map(() => room-- > 0);
        imported.push(
          ...mails.filter((_, i) => taken[i]).map((mail) => new TextDecoder().decode(mail.raw)),
        );
        return {
          imported: taken.filter(Boolean).length,
          failed: [],
          ids: taken.map((ok, i) => (ok ? `e${i}` : null)),
          deferred: taken.flatMap((ok, i) => (ok ? [] : [i])),
        };
      },
    } as unknown as Importer;
    const fetcher = createFetcher({
      store,
      importer,
      sealer: { seal: async (text) => text, open: async (text) => text },
    });

    await fetcher.enqueue("x");
    expect(account.status).toBe("active");
    expect(account.lastError).toBe(QUOTA_NOTICE);
    expect(QUOTA_NOTICE).toContain("alle 2 Minuten");
    expect(account.state).toEqual({ INBOX: { uidValidity: "1", lastUid: 1 } });
    expect(account.counts).toMatchObject({ imported: 1, failed: 0 });

    room = Infinity; // the blobs expired
    await fetcher.enqueue("x");
    expect(imported).toEqual(["mail 1", "mail 2", "mail 3"]);
    expect(account.lastError).toBeNull();
    expect(account.state).toEqual({ INBOX: { uidValidity: "1", lastUid: 3 } });
    expect(account.counts).toMatchObject({ imported: 3, failed: 0 });
  });
});
