import { expect, it, vi } from "vitest";
import type { Importer, MailToImport } from "../migration/importer";
import { createFetcher } from "./fetcher";
import type { ExternalAccount, ExternalStore } from "./store";

/** Der Anbieter hat 30 Mails im Posteingang und eine unter „Kunden“; `broken`: diese UID fehlt. */
const provider = vi.hoisted(() => ({ broken: 0 }));
const uidsOf = (path: string) =>
  path === "INBOX" ? Array.from({ length: 30 }, (_, i) => i + 1) : [1];

vi.mock("../migration/imap-source", async (original) => ({
  ...(await original<typeof import("../migration/imap-source")>()),
  openImap: async () => ({
    ok: true,
    value: {
      folders: async () => ["INBOX", "Kunden"].map((path) => ({ path, delimiter: "/", flags: [] })),
      newUids: async (path: string, after: number) => ({
        uidValidity: "1",
        uids: uidsOf(path).filter((uid) => uid > after),
      }),
      heads: async (path: string, uids: number[]) =>
        uids.map((uid) => ({
          uid,
          messageId: `${path}-${uid}`,
          flags: new Set<string>(),
          internalDate: null,
          size: 10,
        })),
      sources: async (path: string, uids: number[]) => {
        if (uids.includes(provider.broken)) throw new Error("Verbindung getrennt");
        return new Map(uids.map((uid) => [uid, new TextEncoder().encode(`${path}-${uid}`)]));
      },
      close: async () => {},
    },
  }),
}));

it("counts every mail once when a folder breaks off within a page and the next run goes on", async () => {
  let account = {
    id: "x",
    accountId: "anna",
    status: "active",
    target: "inbox",
    allFolders: true,
    state: {},
    counts: { imported: 0, added: 0, failed: 0 },
  } as unknown as ExternalAccount;
  const saved: Partial<ExternalAccount>[] = [];
  const store = {
    get: async () => account,
    update: async (_id: string, change: Partial<ExternalAccount>) => {
      saved.push(structuredClone(change));
      account = structuredClone({ ...account, ...change });
    },
  } as unknown as ExternalStore;
  const stored = new Map<string, string>();
  const importer = {
    folders: async () => [
      { id: "inbox", name: "Posteingang", parentId: null, role: "inbox" },
      { id: "kunden", name: "Kunden", parentId: null, role: null },
    ],
    knownMessageIds: async () => new Map(stored),
    addToFolders: async () => undefined,
    importMails: async (_account: string, mails: MailToImport[]) => {
      const ids = mails.map((mail) => new TextDecoder().decode(mail.raw));
      for (const id of ids) stored.set(id, id);
      return { imported: ids.length, failed: [], ids, deferred: [] };
    },
  } as unknown as Importer;
  const fetcher = createFetcher({
    store,
    importer,
    sealer: { seal: async (text) => text, open: async (text) => text },
  });

  provider.broken = 30; // der zweite Stapel des Posteingangs
  await fetcher.enqueue("x");
  expect(account.lastError).toContain("INBOX");
  // Vom Posteingang ist gespeichert, was vor dem gescheiterten Stapel liegt.
  expect(account.state).toEqual({
    INBOX: { uidValidity: "1", lastUid: 25 },
    Kunden: { uidValidity: "1", lastUid: 1 },
  });
  expect(account.counts).toEqual({ imported: 26, added: 0, failed: 0 });
  // Jede Seite speichert beides zusammen: Auch ein Neustart danach zählt nichts neu.
  const Kunden = { uidValidity: "1", lastUid: 1 };
  expect(saved.filter((change) => change.state).slice(0, 2)).toEqual([
    { state: { Kunden }, counts: { imported: 1, added: 0, failed: 0 } },
    {
      state: { Kunden, INBOX: { uidValidity: "1", lastUid: 25 } },
      counts: { imported: 26, added: 0, failed: 0 },
    },
  ]);

  provider.broken = 0;
  await fetcher.enqueue("x");
  expect(account.counts).toEqual({ imported: 31, added: 0, failed: 0 });
});
