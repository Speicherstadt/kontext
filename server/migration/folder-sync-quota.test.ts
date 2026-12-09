import { describe, expect, it } from "vitest";
import { syncFolder } from "./folder-sync";
import { type ImapSource, MAX_MAIL_BYTES } from "./imap-source";
import type { Importer } from "./importer";
import type { FolderState, SyncCounts } from "./syncs";

const head = (uid: number, size = 1000) => ({
  uid,
  messageId: `${uid}@x`,
  flags: new Set<string>(),
  internalDate: null,
  size,
});

describe("syncFolder at Stalwart's upload quota", () => {
  it("counts a mail too large to fetch once, also when the run stops before it", async () => {
    // Four mails, the last one larger than the limit; Stalwart takes 2 in the first run.
    const heads = [head(1), head(2), head(3), head(4, MAX_MAIL_BYTES + 1)];
    const source = {
      newUids: async (_path: string, after: number) => ({
        uidValidity: "1",
        uids: heads.map((h) => h.uid).filter((uid) => uid > after),
      }),
      heads: async (_path: string, uids: number[]) => heads.filter((h) => uids.includes(h.uid)),
      sources: async (_path: string, uids: number[]) =>
        new Map(uids.map((uid) => [uid, new Uint8Array([uid])])),
    } as unknown as ImapSource;
    let room = 2;
    const importer = {
      addToFolders: async () => undefined,
      importMails: async (_account: string, mails: { raw: Uint8Array }[]) => {
        const taken = mails.map(() => room-- > 0);
        return {
          imported: taken.filter(Boolean).length,
          failed: [],
          ids: mails.map((mail, i) => (taken[i] ? `email-${mail.raw[0]}` : null)),
          deferred: taken.flatMap((ok, i) => (ok ? [] : [i])),
        };
      },
    } as unknown as Importer;
    const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
    const run = (previous: FolderState | undefined) =>
      syncFolder({
        importer,
        source,
        accountId: "a",
        path: "INBOX",
        mailboxId: "m",
        known: new Map(),
        counts,
        previous,
        save: async () => undefined,
      });

    const first = await run({ uidValidity: "1", lastUid: 0 });
    expect(first.stopped).toBe(true);
    room = Infinity; // the blobs expired: the next run goes on from where the first stopped
    const second = await run(first.state);

    expect(second).toEqual({ state: { uidValidity: "1", lastUid: 4 }, stopped: false });
    // Mails 1–3 imported, mail 4 failed – once, not once per run.
    expect(counts).toMatchObject({ imported: 3, failed: 1 });
  });
});
