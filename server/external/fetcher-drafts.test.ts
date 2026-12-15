import { beforeEach, describe, expect, it, vi } from "vitest";
import { createImporter } from "../migration/importer";
import { createFetcher } from "./fetcher";
import type { ExternalAccount, ExternalStore } from "./store";

type ProviderMail = { uid: number; messageId: string; flags: string[] };

/** Der Posteingang beim Anbieter (UIDVALIDITY 1). */
const provider = vi.hoisted(() => ({ inbox: [] as ProviderMail[] }));

vi.mock("../migration/imap-source", async (original) => ({
  ...(await original<typeof import("../migration/imap-source")>()),
  openImap: async () => ({
    ok: true,
    value: {
      newUids: async (_path: string, after: number) => ({
        uidValidity: "1",
        uids: provider.inbox.map((mail) => mail.uid).filter((uid) => uid > after),
      }),
      heads: async (_path: string, uids: number[]) =>
        provider.inbox
          .filter((mail) => uids.includes(mail.uid))
          .map((mail) => ({
            uid: mail.uid,
            messageId: mail.messageId,
            flags: new Set(mail.flags),
            internalDate: null,
            size: 100,
          })),
      sources: async (_path: string, uids: number[]) =>
        new Map(
          provider.inbox
            .filter((mail) => uids.includes(mail.uid))
            .map((mail) => [
              mail.uid,
              new TextEncoder().encode(`Message-ID: <${mail.messageId}>\r\n\r\nMail ${mail.uid}`),
            ]),
        ),
      close: async () => {},
    },
  }),
}));

type StoredEmail = {
  id: string;
  messageId: string[];
  keywords: Record<string, true>;
  mailboxIds: Record<string, true>;
};
type Call = [string, Record<string, unknown>, string];

/**
 * Ein Stalwart-Konto mit Posteingang und Entwürfen, das die Methoden des Importers beantwortet:
 * Email/query und Email/get (bekannte Mails), Blob/upload und Email/import, Email/set (weiterer
 * Ordner für eine schon vorhandene Mail).
 */
const fakeStalwart = (emails: StoredEmail[]) => {
  const blobs = new Map<string, string>();
  /** Beantwortet einen Aufruf; Email/query zusammen mit dem Email/get dahinter. */
  const answer = (calls: Call[]): Call[] => {
    const [method, args, tag] = calls[0]!;
    if (method === "Mailbox/get")
      return [
        [
          method,
          {
            list: [
              { id: "inbox", name: "Posteingang", parentId: null, role: "inbox" },
              { id: "drafts", name: "Entwürfe", parentId: null, role: "drafts" },
            ],
          },
          tag,
        ],
      ];
    if (method === "Email/query") {
      const properties = calls[1]![1].properties as string[];
      const list = emails.map((email) =>
        Object.fromEntries([
          ["id", email.id],
          ...properties.map((p) => [p, email[p as keyof StoredEmail]]),
        ]),
      );
      return [
        [method, { ids: emails.map((email) => email.id) }, "q"],
        ["Email/get", { list }, "g"],
      ];
    }
    if (method === "Blob/upload") {
      const create = args.create as Record<string, { data: { "data:asBase64": string }[] }>;
      for (const [key, blob] of Object.entries(create))
        blobs.set(key, Buffer.from(blob.data[0]!["data:asBase64"], "base64").toString());
      return [
        [
          method,
          { created: Object.fromEntries([...blobs.keys()].map((k) => [k, { id: k }])) },
          tag,
        ],
      ];
    }
    if (method === "Email/import") {
      const created: Record<string, { id: string }> = {};
      for (const [key, mail] of Object.entries(
        args.emails as Record<
          string,
          { blobId: string; mailboxIds: Record<string, true>; keywords: Record<string, true> }
        >,
      )) {
        const text = blobs.get(mail.blobId.replace(/^#/, "")) ?? "";
        const id = `e${emails.length + 1}`;
        emails.push({
          id,
          messageId: [/Message-ID: <([^>]+)>/.exec(text)![1]!],
          keywords: mail.keywords,
          mailboxIds: mail.mailboxIds,
        });
        created[key] = { id };
      }
      return [[method, { created }, tag]];
    }
    if (method === "Email/set") {
      for (const [id, patch] of Object.entries(args.update as Record<string, object>))
        for (const path of Object.keys(patch)) {
          const email = emails.find((e) => e.id === id)!;
          email.mailboxIds[path.replace("mailboxIds/", "")] = true;
        }
      return [[method, { updated: {} }, tag]];
    }
    throw new Error(`unerwartet: ${method}`);
  };
  const request = async (calls: Call[]): Promise<Call[]> =>
    calls[0]![0] === "Email/query" ? answer(calls) : calls.flatMap((call) => answer([call]));
  return createImporter(request, async () => "unused");
};

const fetchInbox = async (emails: StoredEmail[], state: ExternalAccount["state"]) => {
  let account = {
    id: "x",
    accountId: "anna",
    email: "anna@gmail.test",
    status: "active",
    target: "inbox",
    allFolders: false,
    folderId: null,
    state,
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
  await createFetcher({
    store,
    importer: fakeStalwart(emails),
    sealer: { seal: async (text) => text, open: async (text) => text },
  }).enqueue("x");
  return account;
};

const draft = (id: string, messageId: string): StoredEmail => ({
  id,
  messageId: [messageId],
  keywords: { $draft: true },
  mailboxIds: { drafts: true },
});

describe("fetching another mailbox with drafts around", () => {
  beforeEach(() => {
    provider.inbox = [];
  });

  it("takes a sent mail as a mail of its own, not as the draft with its Message-ID", async () => {
    // Der Entwurf liegt schon im Konto; die daraus gesendete Mail kommt beim Anbieter an (etwa
    // als Kopie an sich selbst) und trägt dieselbe Message-ID.
    const emails = [draft("e1", "brief@x")];
    provider.inbox = [{ uid: 5, messageId: "brief@x", flags: [] }];

    const account = await fetchInbox(emails, { INBOX: { uidValidity: "1", lastUid: 4 } });

    expect(account.lastError).toBeNull();
    expect(emails).toEqual([
      draft("e1", "brief@x"),
      { id: "e2", messageId: ["brief@x"], keywords: {}, mailboxIds: { inbox: true } },
    ]);
    expect(account.counts).toMatchObject({ imported: 1, added: 0 });
  });

  it("does not import a draft a second time that the account already has", async () => {
    // Der Anbieter hat den Posteingang neu aufgebaut (neue UIDVALIDITY): Alles kommt noch einmal,
    // auch ein schon übernommener Entwurf.
    const emails = [draft("e1", "notiz@x")];
    provider.inbox = [{ uid: 1, messageId: "notiz@x", flags: ["\\Draft"] }];

    const account = await fetchInbox(emails, { INBOX: { uidValidity: "0", lastUid: 9 } });

    expect(account.lastError).toBeNull();
    expect(emails).toHaveLength(1);
    expect(account.counts).toMatchObject({ imported: 0, added: 1 });
  });

  it("keeps a sent mail apart from a draft imported earlier in the same run", async () => {
    // Erstabruf mit altem Posteingang: Der Entwurf steht auf der ersten Seite (200 Köpfe), die
    // daraus gesendete Mail mit derselben Message-ID erst auf der zweiten.
    const emails: StoredEmail[] = [];
    provider.inbox = [
      { uid: 1, messageId: "angebot@x", flags: ["\\Draft"] },
      ...Array.from({ length: 199 }, (_, i) => ({ uid: i + 2, messageId: `f${i}@x`, flags: [] })),
      { uid: 201, messageId: "angebot@x", flags: [] },
    ];

    const account = await fetchInbox(emails, {});

    expect(account.lastError).toBeNull();
    expect(account.counts).toMatchObject({ imported: 201, added: 0 });
    expect(emails.filter((email) => email.messageId[0] === "angebot@x")).toEqual([
      {
        id: "e1",
        messageId: ["angebot@x"],
        keywords: { $draft: true },
        mailboxIds: { inbox: true },
      },
      { id: "e201", messageId: ["angebot@x"], keywords: {}, mailboxIds: { inbox: true } },
    ]);
  });
});
