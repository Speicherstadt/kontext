import { describe, expect, it, vi } from "vitest";
import type { Importer } from "./importer";
import { createSyncRunner } from "./sync-runner";
import { MOVE_QUOTA_NOTICE, type Sync, type Syncs } from "./syncs";

vi.mock("./imap-source", async (original) => ({
  ...(await original<typeof import("./imap-source")>()),
  openImap: async () => ({
    ok: true,
    value: {
      folders: async () => [
        { path: "INBOX", delimiter: "/", flags: [] },
        { path: "Kunden", delimiter: "/", flags: [] },
      ],
      close: async () => {},
    },
  }),
}));

/** Der Posteingang hält an der Upload-Grenze an, „Kunden“ ginge durch. */
const synced: string[] = [];
vi.mock("./folder-sync", () => ({
  syncFolder: async ({ path }: { path: string }) => {
    synced.push(path);
    return { state: { uidValidity: "1", lastUid: 0 }, stopped: path === "INBOX" };
  },
}));

describe("an IMAP move at Stalwart's upload quota", () => {
  it("stops after the folder that reached it and says so", async () => {
    let sync = {
      id: "s",
      accountId: "a",
      provider: "imap",
      host: "imap.test",
      port: 993,
      login: "anna",
      secret: "pw",
      status: "active",
      state: {},
      counts: { imported: 0, added: 0, failed: 0 },
    } as unknown as Sync;
    const syncs = {
      get: async () => sync,
      update: async (_id: string, change: Partial<Sync>) => {
        sync = { ...sync, ...change };
      },
    } as unknown as Syncs;
    const importer = {
      knownMessageIds: async () => new Map(),
      folders: async () => [
        { id: "inbox", name: "Posteingang", parentId: null, role: "inbox" },
        { id: "kunden", name: "Kunden", parentId: null, role: null },
      ],
    } as unknown as Importer;

    await createSyncRunner({
      syncs,
      importer,
      sealer: { seal: async (text) => text, open: async (text) => text },
    }).enqueue("s");

    expect(synced).toEqual(["INBOX"]);
    expect(sync).toMatchObject({ status: "active", lastError: MOVE_QUOTA_NOTICE });
  });
});
