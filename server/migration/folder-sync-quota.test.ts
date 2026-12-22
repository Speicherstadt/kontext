import { describe, expect, it } from "vitest";
import { syncFolder } from "./folder-sync";
import { type ImapSource, MAX_MAIL_BYTES } from "./imap-source";
import { createImporter, type Importer, INLINE_LIMIT } from "./importer";
import { addCounts, type FolderState, type SyncCounts } from "./syncs";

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
        previous,
        save: async (_state, counted) => {
          Object.assign(counts, addCounts(counts, counted));
        },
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

/** Eine Quelle mit den Mails `heads`; `missing` liefert der Anbieter nie aus. */
const sourceOf = (heads: ReturnType<typeof head>[], missing: number[] = []) =>
  ({
    newUids: async (_path: string, after: number) => ({
      uidValidity: "1",
      uids: heads.map((h) => h.uid).filter((uid) => uid > after),
    }),
    heads: async (_path: string, uids: number[]) => heads.filter((h) => uids.includes(h.uid)),
    sources: async (_path: string, uids: number[]) =>
      new Map(
        uids
          .filter((uid) => !missing.includes(uid))
          .map((uid) => [uid, new Uint8Array(heads.find((h) => h.uid === uid)!.size).fill(uid)]),
      ),
  }) as unknown as ImapSource;

/** Ein Importer, der `quota.room` Mails annimmt und den Rest zurückstellt. */
const importerWithRoom = (quota: { room: number }) =>
  ({
    addToFolders: async () => undefined,
    importMails: async (_account: string, mails: { raw: Uint8Array }[]) => {
      const taken = mails.map(() => quota.room-- > 0);
      return {
        imported: taken.filter(Boolean).length,
        failed: [],
        ids: mails.map((mail, i) => (taken[i] ? `email-${mail.raw[0]}` : null)),
        deferred: taken.flatMap((ok, i) => (ok ? [] : [i])),
      };
    },
  }) as unknown as Importer;

const runsOf = (importer: Importer, source: ImapSource, known = new Map<string, string>()) => {
  const counts = { imported: 0, added: 0, failed: 0 } as SyncCounts;
  const run = (previous: FolderState) =>
    syncFolder({
      importer,
      source,
      accountId: "a",
      path: "INBOX",
      mailboxId: "m",
      known,
      previous,
      save: async (_state, counted) => {
        Object.assign(counts, addCounts(counts, counted));
      },
    });
  return { counts, run };
};

describe("syncFolder over two runs at Stalwart's upload quota", () => {
  const twoRuns = async (known: Map<string, string>, missing: number[] = []) => {
    const quota = { room: 1 };
    const { counts, run } = runsOf(
      importerWithRoom(quota),
      sourceOf(
        [1, 2, 3, 4, 5].map((uid) => head(uid)),
        missing,
      ),
      known,
    );
    const first = await run({ uidValidity: "1", lastUid: 0 });
    expect(first.stopped).toBe(true);
    quota.room = Infinity; // Stalwarts Zeitfenster ist vorbei
    expect((await run(first.state)).stopped).toBe(false);
    return counts;
  };

  it("counts a mail already in the account once as added", async () => {
    // Mail 4 liegt schon im Konto; der erste Lauf hält bei Mail 2 an.
    const counts = await twoRuns(new Map([["4@x", "email-old-4"]]));
    expect(counts).toMatchObject({ imported: 4, added: 1, failed: 0 });
  });

  it("counts a mail the provider does not deliver once as failed", async () => {
    // Mail 4 kommt vom Anbieter nie an; der erste Lauf hält bei Mail 2 an.
    const counts = await twoRuns(new Map(), [4]);
    expect(counts).toMatchObject({ imported: 4, added: 0, failed: 1 });
  });
});

describe("a large mail at Stalwart's upload quota", () => {
  it("is not skipped: the run stops before it and the next one starts there", async () => {
    // Mail 1 klein, Mail 2 größer als INLINE_LIMIT (eigener Upload), Mail 3 klein; Platz für eine.
    let used = 0;
    type Call = [string, Record<string, unknown>, string];
    const request = async (calls: Call[]): Promise<Call[]> => {
      const [[method, args, tag]] = calls as [Call];
      if (method === "Blob/upload") {
        const created: Record<string, { id: string }> = {};
        const notCreated: Record<string, { type: string }> = {};
        for (const key of Object.keys(args.create as object))
          if (++used > 1) notCreated[key] = { type: "overQuota" };
          else created[key] = { id: `blob-${used}` };
        return [[method, { created, notCreated }, tag]];
      }
      const emails = Object.keys(args.emails as object);
      return [[method, { created: Object.fromEntries(emails.map((k) => [k, { id: k }])) }, tag]];
    };
    const upload = async () => {
      if (++used > 1) throw Object.assign(new Error("Stalwart-Upload: 429"), { status: 429 });
      return `blob-${used}`;
    };
    const { counts, run } = runsOf(
      createImporter(request, upload),
      sourceOf([head(1), head(2, INLINE_LIMIT + 1), head(3)]),
    );

    expect(await run({ uidValidity: "1", lastUid: 0 })).toEqual({
      state: { uidValidity: "1", lastUid: 1 },
      stopped: true,
    });
    expect(counts).toMatchObject({ imported: 1, failed: 0 });
  });
});

describe("a mail Stalwart refuses after the stop at its upload quota", () => {
  it("counts as failed once, not once per run", async () => {
    // Platz für eine Mail; Mail 3 lehnt Stalwart in jedem Lauf ab (nicht wegen der Grenze).
    const quota = { room: 1 };
    const importer = {
      addToFolders: async () => undefined,
      importMails: async (_account: string, mails: { raw: Uint8Array }[]) => {
        const results = mails.map((mail) =>
          mail.raw[0] === 3 ? "refused" : quota.room-- > 0 ? "taken" : "deferred",
        );
        return {
          imported: results.filter((r) => r === "taken").length,
          failed: results.filter((r) => r === "refused").map(() => "invalidProperties"),
          ids: mails.map((mail, i) => (results[i] === "taken" ? `email-${mail.raw[0]}` : null)),
          deferred: results.flatMap((r, i) => (r === "deferred" ? [i] : [])),
        };
      },
    } as unknown as Importer;
    const { counts, run } = runsOf(importer, sourceOf([1, 2, 3, 4].map((uid) => head(uid))));

    const first = await run({ uidValidity: "1", lastUid: 0 });
    expect(first).toEqual({ state: { uidValidity: "1", lastUid: 1 }, stopped: true });
    quota.room = Infinity; // Stalwarts Zeitfenster ist vorbei
    expect((await run(first.state)).stopped).toBe(false);

    // Mails 1, 2 und 4 importiert, Mail 3 einmal fehlgeschlagen.
    expect(counts).toMatchObject({ imported: 3, failed: 1 });
  });
});
