import { describe, expect, it } from "vitest";
import type { Importer, MailToImport } from "../importer";
import type { FolderState, SyncCounts } from "../syncs";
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

    await expect(
      runM365({
        graph,
        importer,
        accountId: "a",
        user: "anna@firma.test",
        state,
        counts: { imported: 0, added: 0, failed: 0 } as SyncCounts,
        save: async () => undefined,
      }),
    ).rejects.toThrow("Grenze für Uploads");
    expect(state.f1).toBeUndefined();
  });
});
