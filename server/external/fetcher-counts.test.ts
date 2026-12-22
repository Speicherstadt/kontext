import { expect, it, vi } from "vitest";
import type { Importer, MailToImport } from "../migration/importer";
import { createFetcher } from "./fetcher";
import type { ExternalAccount, ExternalStore } from "./store";

/**
 * Der Anbieter hat 30 Mails im Posteingang und eine unter „Kunden“, alle von heute (kein eigenes
 * Datum); `broken`: An dieser UID bricht die Verbindung ab.
 */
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

/** Ein Abruf in ein Konto, in dem die Mails `old` seit Langem liegen. */
const setup = (state: ExternalAccount["state"] = {}, old: string[] = []) => {
  let account = {
    id: "x",
    accountId: "anna",
    status: "active",
    target: "inbox",
    allFolders: true,
    state,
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
  const stored = new Map(old.map((id) => [id, id]));
  const imported: string[] = [];
  const importer = {
    folders: async () => [
      { id: "inbox", name: "Posteingang", parentId: null, role: "inbox" },
      { id: "kunden", name: "Kunden", parentId: null, role: null },
    ],
    // Mit `after` nur, was seitdem ankam (importer.ts).
    knownMessageIds: async (_account: string, after?: Date) =>
      new Map([...stored].filter(([id]) => !after || !old.includes(id))),
    addToFolders: async () => undefined,
    importMails: async (_account: string, mails: MailToImport[]) => {
      const ids = mails.map((mail) => new TextDecoder().decode(mail.raw));
      for (const id of ids) stored.set(id, id);
      imported.push(...ids);
      return { imported: ids.length, failed: [], ids, deferred: [] };
    },
  } as unknown as Importer;
  const fetcher = createFetcher({
    store,
    importer,
    sealer: { seal: async (text) => text, open: async (text) => text },
  });
  return { fetcher, saved, imported, read: () => account };
};

it("counts every mail once when a folder breaks off within a page and the next run goes on", async () => {
  const { fetcher, saved, read } = setup();
  provider.broken = 30; // der zweite Stapel des Posteingangs
  await fetcher.enqueue("x");
  expect(read().lastError).toContain("INBOX");
  // Vom Posteingang ist gespeichert, was vor dem gescheiterten Stapel liegt.
  expect(read().state).toEqual({
    INBOX: { uidValidity: "1", lastUid: 25 },
    Kunden: { uidValidity: "1", lastUid: 1 },
  });
  expect(read().counts).toEqual({ imported: 26, added: 0, failed: 0 });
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
  expect(read().counts).toEqual({ imported: 31, added: 0, failed: 0 });
});

it("finds the old copies again when the first run over a rebuilt folder breaks off", async () => {
  // Neue UIDVALIDITY: Der Anbieter hat den Posteingang neu aufgebaut. Mail 1 fehlt im Konto.
  const old = uidsOf("INBOX")
    .slice(1)
    .map((uid) => `INBOX-${uid}`);
  const before = {
    INBOX: { uidValidity: "0", lastUid: 90 },
    Kunden: { uidValidity: "1", lastUid: 1 },
  };
  const { fetcher, imported, read } = setup(before, old);
  provider.broken = 1;
  await fetcher.enqueue("x");
  expect(read().lastError).toContain("Verbindung getrennt");

  provider.broken = 0;
  await fetcher.enqueue("x");
  expect(imported).toEqual(["INBOX-1"]);
  expect(read().counts).toEqual({ imported: 1, added: 29, failed: 0 });
  expect(read().state.INBOX).toEqual({ uidValidity: "1", lastUid: 30 });
});
