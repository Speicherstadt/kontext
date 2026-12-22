import { describe, expect, it } from "vitest";
import { type Importer, INLINE_LIMIT, type MailToImport } from "../importer";
import { addCounts, type FolderState, type SyncCounts } from "../syncs";
import type { Graph } from "./graph";
import { runM365 } from "./sync";

describe("a move from Microsoft 365 at Stalwart's upload quota", () => {
  it("stops before the folder's delta link is saved, so the next run asks for the mails again", async () => {
    const graph = {
      get: async () => {
        throw new Error("no well-known folder");
      },
      all: async (url: string) => {
        if (url.includes("/mailFolders?")) return { items: [{ id: "f1", displayName: "Kunden" }] };
        if (url.includes("/messages/delta"))
          return {
            items: [
              { id: "m1", internetMessageId: "<1@x>" },
              { id: "m2", internetMessageId: "<2@x>" },
            ],
            deltaLink: "https://graph/delta-after",
          };
        return { items: [] };
      },
      mime: async (_user: string, id: string) => new TextEncoder().encode(`mail ${id}`),
    } as unknown as Graph;
    const importer = {
      knownMessageIds: async () => new Map(),
      folders: async () => [{ id: "inbox", name: "Posteingang", parentId: null, role: "inbox" }],
      createFolder: async () => "kunden",
      // Stalwart takes the first mail; the second is over its upload quota.
      importMails: async (_account: string, mails: MailToImport[]) => ({
        imported: 1,
        failed: [],
        ids: mails.map((_, i) => (i === 0 ? "e0" : null)),
        deferred: mails.flatMap((_, i) => (i === 0 ? [] : [i])),
      }),
    } as unknown as Importer;
    const state: Record<string, FolderState> = {};
    const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;

    await expect(
      runM365({
        graph,
        importer,
        accountId: "a",
        user: "anna@firma.test",
        state,
        save: async (counted) => {
          Object.assign(counts, addCounts(counts, counted));
        },
      }),
    ).rejects.toThrow("Grenze für Uploads");
    expect(state.f1).toBeUndefined();
    // Die erste Mail ist importiert und zählt, auch wenn der Lauf danach anhält.
    expect(counts).toMatchObject({ imported: 1, failed: 0 });
  });

  it("counts a mail Stalwart refuses once, not once per run", async () => {
    // m1 groß, Stalwart lehnt sie ab (nicht wegen der Grenze); m2 klein, im ersten Lauf über der Grenze.
    const graph = {
      get: async () => {
        throw new Error("no well-known folder");
      },
      all: async (url: string) => {
        if (url.includes("/mailFolders?")) return { items: [{ id: "f1", displayName: "Kunden" }] };
        if (url.includes("/messages/delta"))
          return {
            items: [
              { id: "m1", internetMessageId: "<1@x>" },
              { id: "m2", internetMessageId: "<2@x>" },
            ],
            deltaLink: "https://graph/delta-after",
          };
        return { items: [] };
      },
      mime: async (_user: string, id: string) =>
        id === "m1" ? new Uint8Array(INLINE_LIMIT + 1) : new TextEncoder().encode(`mail ${id}`),
    } as unknown as Graph;
    const imported = new Map<string, string>();
    let quota = true;
    const importer = {
      knownMessageIds: async () => new Map(imported),
      folders: async () => [{ id: "inbox", name: "Posteingang", parentId: null, role: "inbox" }],
      createFolder: async () => "kunden",
      importMails: async (_account: string, mails: MailToImport[]) => {
        if (mails[0]!.raw.length > INLINE_LIMIT)
          return { imported: 0, failed: ["invalid"], ids: [null], deferred: [] };
        if (quota) return { imported: 0, failed: [], ids: mails.map(() => null), deferred: [0] };
        imported.set("2@x", "e2");
        return { imported: 1, failed: [], ids: ["e2"], deferred: [] };
      },
    } as unknown as Importer;
    const state: Record<string, FolderState> = {};
    const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
    const run = () =>
      runM365({
        graph,
        importer,
        accountId: "a",
        user: "anna@firma.test",
        state,
        save: async (counted) => {
          Object.assign(counts, addCounts(counts, counted));
        },
      });

    await expect(run()).rejects.toThrow("Grenze für Uploads");
    quota = false; // Stalwarts Zeitfenster ist vorbei
    await run();

    expect(counts).toMatchObject({ imported: 1, failed: 1 });
  });
});
