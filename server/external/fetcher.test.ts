import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImapFolder } from "../migration/imap-folders";
import type { Folder, Importer, MailToImport } from "../migration/importer";
import { checkSince, createFetcher, FETCH_EVERY_MS, isDue, QUOTA_NOTICE } from "./fetcher";
import type { ExternalAccount, ExternalStore } from "./store";

type FakeMail = { uid: number; messageId: string };

/** The provider's mailbox: its folders and the mails in each (UIDVALIDITY 1 everywhere). */
const provider = vi.hoisted(() => ({
  folders: [] as ImapFolder[],
  mails: {} as Record<string, FakeMail[]>,
  listed: 0,
  /** Folders the provider refuses to open, as imapflow reports it. */
  refused: new Set<string>(),
}));

vi.mock("../migration/imap-source", async (original) => ({
  ...(await original<typeof import("../migration/imap-source")>()),
  openImap: async () => ({
    ok: true,
    value: {
      folders: async () => {
        provider.listed++;
        return provider.folders;
      },
      newUids: async (path: string, after: number) => {
        if (provider.refused.has(path))
          throw Object.assign(new Error("Command failed"), {
            responseStatus: "NO",
            responseText: "[NONEXISTENT] Unknown Mailbox",
          });
        return {
          uidValidity: "1",
          uids: (provider.mails[path] ?? []).map((mail) => mail.uid).filter((uid) => uid > after),
        };
      },
      heads: async (path: string, uids: number[]) =>
        (provider.mails[path] ?? [])
          .filter((mail) => uids.includes(mail.uid))
          .map((mail) => ({ ...mail, flags: new Set<string>(), internalDate: null, size: 10 })),
      sources: async (_path: string, uids: number[]) =>
        new Map(uids.map((uid) => [uid, new TextEncoder().encode(`mail ${uid}`)])),
      close: async () => {},
    },
  }),
}));

/** The person's Stalwart account: what was imported where, which mail got one more folder. */
const fakeImporter = (quotaAfter = Infinity) => {
  const folders: Folder[] = [
    { id: "inbox", name: "Posteingang", parentId: null, role: "inbox" },
    { id: "sent", name: "Gesendet", parentId: null, role: "sent" },
  ];
  const imported: MailToImport[] = [];
  const added: Record<string, string>[] = [];
  const importer = {
    folders: async () => folders,
    createFolder: async (_account: string, name: string, parentId: string | null) => {
      const id = `new-${name}`;
      folders.push({ id, name, parentId, role: null });
      return id;
    },
    knownMessageIds: async () => new Map<string, string>(),
    addToFolders: async (_account: string, folderOf: Record<string, string>) => {
      if (Object.keys(folderOf).length) added.push(folderOf);
    },
    importMails: async (_account: string, mails: MailToImport[]) => {
      const room = Math.max(0, quotaAfter - imported.length);
      const taken = mails.slice(0, room);
      imported.push(...taken);
      return {
        imported: taken.length,
        failed: [],
        ids: mails.map((_, i) => (i < room ? `e${imported.length - taken.length + i}` : null)),
        deferred: mails.flatMap((_, i) => (i < room ? [] : [i])),
      };
    },
  } as unknown as Importer;
  return { importer, imported, added };
};

const fetchOnce = async (patch: Partial<ExternalAccount>, quotaAfter = Infinity) => {
  let account = {
    id: "x",
    accountId: "anna",
    email: "anna@gmail.test",
    status: "active",
    target: "inbox",
    allFolders: false,
    folderId: null,
    state: {},
    counts: { imported: 0, added: 0, failed: 0 },
    lastRunAt: null,
    lastError: null,
    ...patch,
  } as unknown as ExternalAccount;
  const store = {
    get: async () => account,
    update: async (_id: string, change: Partial<ExternalAccount>) => {
      account = { ...account, ...change };
    },
  } as unknown as ExternalStore;
  const fake = fakeImporter(quotaAfter);
  const fetcher = createFetcher({
    store,
    importer: fake.importer,
    sealer: { seal: async (text) => text, open: async (text) => text },
  });
  await fetcher.enqueue("x");
  return { ...fake, account: () => account };
};

const gmailFolder = (path: string, specialUse?: string): ImapFolder => ({
  path,
  delimiter: "/",
  specialUse,
  flags: [],
});

describe("fetching all folders", () => {
  provider.folders = [
    gmailFolder("[Gmail]/Gesendet", "\\Sent"),
    gmailFolder("Kunden"),
    gmailFolder("[Gmail]/Spam", "\\Junk"),
    gmailFolder("INBOX"),
  ];
  provider.mails = {
    INBOX: [
      { uid: 1, messageId: "<alt@x>" },
      { uid: 2, messageId: "<neu@x>" },
    ],
    "[Gmail]/Gesendet": [{ uid: 5, messageId: "<antwort@x>" }],
    // Gmail shows the inbox mail under the label "Kunden" too.
    Kunden: [{ uid: 3, messageId: "<neu@x>" }],
    "[Gmail]/Spam": [{ uid: 9, messageId: "<spam@x>" }],
  };

  it("takes over every real folder once, the inbox first, and keeps a state per folder", async () => {
    const { imported, added, account } = await fetchOnce({
      allFolders: true,
      // An account from before: only the inbox's state, the first mail already fetched.
      state: { INBOX: { uidValidity: "1", lastUid: 1 } },
    });

    expect(account().lastError).toBeNull();
    expect(imported.map((mail) => [mail.mailboxId, new TextDecoder().decode(mail.raw)])).toEqual([
      ["inbox", "mail 2"],
      ["sent", "mail 5"],
    ]);
    expect(added).toEqual([{ e0: "new-Kunden" }]);
    expect(account().state).toEqual({
      INBOX: { uidValidity: "1", lastUid: 2 },
      "[Gmail]/Gesendet": { uidValidity: "1", lastUid: 5 },
      Kunden: { uidValidity: "1", lastUid: 3 },
    });
  });

  it("puts the folders below the account's own folder when the mails go there", async () => {
    const { imported, added } = await fetchOnce({
      allFolders: true,
      target: "folder",
      state: { INBOX: { uidValidity: "1", lastUid: 1 } },
    });

    expect(imported.map((mail) => mail.mailboxId)).toEqual(["new-anna@gmail.test", "new-Gesendet"]);
    expect(added).toEqual([{ e0: "new-Kunden" }]);
  });

  it("stops at Stalwart's upload quota, says so and goes on from there next time", async () => {
    const { imported, account } = await fetchOnce(
      { allFolders: true, state: { INBOX: { uidValidity: "1", lastUid: 1 } } },
      1,
    );

    expect(imported.map((mail) => mail.mailboxId)).toEqual(["inbox"]);
    expect(account().status).toBe("active");
    expect(account().lastError).toBe(QUOTA_NOTICE);
    expect(QUOTA_NOTICE).toContain("alle 2 Minuten");
    expect(account().state).toEqual({
      INBOX: { uidValidity: "1", lastUid: 2 },
      "[Gmail]/Gesendet": { uidValidity: "1", lastUid: 4 },
    });
  });

  it("leaves out a folder the provider refuses, names it with its answer, fetches the rest", async () => {
    provider.refused = new Set(["Kunden"]);
    try {
      const { imported, account } = await fetchOnce({
        allFolders: true,
        state: { INBOX: { uidValidity: "1", lastUid: 1 } },
      });

      expect(imported.map((mail) => mail.mailboxId)).toEqual(["inbox", "sent"]);
      expect(account().status).toBe("active");
      expect(account().lastError).toBe(
        "Ordner „Kunden“ übersprungen: Command failed (NO [NONEXISTENT] Unknown Mailbox).",
      );
      expect(account().state.Kunden).toBeUndefined();
    } finally {
      provider.refused = new Set();
    }
  });

  it("fetches only the inbox, without listing folders, unless asked for all", async () => {
    provider.listed = 0;
    const { imported } = await fetchOnce({ state: { INBOX: { uidValidity: "1", lastUid: 1 } } });

    expect(provider.listed).toBe(0);
    expect(imported.map((mail) => mail.mailboxId)).toEqual(["inbox"]);
  });
});

const account = (patch: Partial<ExternalAccount>) =>
  ({ status: "active", lastRunAt: null, ...patch }) as ExternalAccount;

describe("new mail while a big folder is still coming over", () => {
  let saved: Pick<typeof provider, "folders" | "mails">;
  beforeEach(() => {
    saved = { folders: provider.folders, mails: provider.mails };
    provider.folders = [gmailFolder("INBOX"), gmailFolder("Archiv"), gmailFolder("Sent", "\\Sent")];
    provider.mails = {
      INBOX: [{ uid: 7, messageId: "<eingang@x>" }],
      // Taken over with "also what is there now": its old mails still come, a few per run.
      Archiv: [1, 2, 3, 4, 5].map((uid) => ({ uid, messageId: `<alt-${uid}@x>` })),
      // Sent later from the phone, after the folder was fetched completely.
      Sent: [
        { uid: 1, messageId: "<frueher@x>" },
        { uid: 2, messageId: "<gerade-gesendet@x>" },
      ],
    };
  });
  afterEach(() => Object.assign(provider, saved));

  it("fetches the folders with little new first, so a backlog does not hold them up", async () => {
    const { imported, account } = await fetchOnce(
      {
        allFolders: true,
        state: {
          INBOX: { uidValidity: "1", lastUid: 6 },
          Archiv: { uidValidity: "1", lastUid: 0 },
          Sent: { uidValidity: "1", lastUid: 1 },
        },
      },
      3,
    );

    const where = imported.map((mail) => [mail.mailboxId, new TextDecoder().decode(mail.raw)]);
    expect(where).toEqual([
      ["inbox", "mail 7"],
      ["sent", "mail 2"],
      ["new-Archiv", "mail 1"],
    ]);
    expect(account().lastError).toBe(QUOTA_NOTICE);
    expect(account().state).toMatchObject({
      Sent: { lastUid: 2 },
      Archiv: { lastUid: 1 },
    });
  });
});

describe("isDue", () => {
  const now = 1_000_000_000;

  it("fetches a new account and one whose last fetch is two minutes old", () => {
    expect(isDue(account({}), now)).toBe(true);
    expect(isDue(account({ lastRunAt: new Date(now - FETCH_EVERY_MS) }), now)).toBe(true);
    expect(isDue(account({ lastRunAt: new Date(now - 30_000) }), now)).toBe(false);
  });

  it("waits while running and after a refused login", () => {
    expect(isDue(account({ status: "running" }), now)).toBe(false);
    expect(isDue(account({ status: "login-failed" }), now)).toBe(false);
  });
});

describe("checkSince", () => {
  const now = new Date("2026-10-25T08:00:00Z");
  const previous = { uidValidity: "7", lastUid: 40 };

  it("checks the whole account on a first run and after the inbox was rebuilt", () => {
    expect(checkSince(undefined, "7", [], now)).toBeNull();
    expect(checkSince(previous, "8", [], now)).toBeNull();
  });

  it("checks new mail only from a day before the oldest of it", () => {
    const heads = [
      { internalDate: new Date("2026-10-25T07:58:00Z") },
      { internalDate: new Date("2026-10-24T20:00:00Z") },
      { internalDate: null },
    ];
    expect(checkSince(previous, "7", heads, now)).toEqual(new Date("2026-10-23T20:00:00Z"));
    expect(checkSince(previous, "7", [{ internalDate: null }], now)).toEqual(
      new Date("2026-10-24T08:00:00Z"),
    );
  });
});
