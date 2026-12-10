import { describe, expect, it } from "vitest";
import { syncFolder } from "./folder-sync";
import type { ImapSource } from "./imap-source";
import type { Importer, MailToImport } from "./importer";
import type { SyncCounts } from "./syncs";

const head = (uid: number, messageId: string, flags: string[] = []) => ({
  uid,
  messageId,
  flags: new Set(flags),
  internalDate: null,
  size: 1000,
});

describe("syncFolder with a draft and the mail sent from it", () => {
  it("does not take the sent mail for the draft fetched before it", async () => {
    const mails: Record<string, ReturnType<typeof head>[]> = {
      Drafts: [head(1, "<brief@x>", ["\\Draft"])],
      Sent: [head(1, "<brief@x>", ["\\Seen"])],
    };
    const source = {
      newUids: async (path: string) => ({ uidValidity: "1", uids: mails[path]!.map((h) => h.uid) }),
      heads: async (path: string) => mails[path]!,
      sources: async (_path: string, uids: number[]) =>
        new Map(uids.map((uid) => [uid, new Uint8Array([uid])])),
    } as unknown as ImapSource;
    const imported: MailToImport[] = [];
    const added: Record<string, string>[] = [];
    const importer = {
      addToFolders: async (_account: string, folderOf: Record<string, string>) => {
        if (Object.keys(folderOf).length) added.push(folderOf);
      },
      importMails: async (_account: string, batch: MailToImport[]) => {
        imported.push(...batch);
        return {
          imported: batch.length,
          failed: [],
          ids: batch.map((_, i) => `email-${imported.length - batch.length + i}`),
          deferred: [],
        };
      },
    } as unknown as Importer;
    const known = new Map<string, string>();
    const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
    for (const [path, mailboxId] of [
      ["Drafts", "drafts"],
      ["Sent", "sent"],
    ] as const)
      await syncFolder({
        importer,
        source,
        accountId: "a",
        path,
        mailboxId,
        known,
        counts,
        previous: undefined,
        save: async () => undefined,
      });

    expect(imported.map((mail) => mail.mailboxId)).toEqual(["drafts", "sent"]);
    expect(added).toEqual([]);
  });
});
