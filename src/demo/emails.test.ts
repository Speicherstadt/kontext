import { describe, expect, it } from "vitest";
import { SUMMARY_PROPERTIES } from "@/jmap/mail";
import { ASSIGNMENT_NAMESPACE, assignmentOf, assignmentPatch } from "@/lib/assignment";
import { notePatch, notesOf } from "@/lib/mail-notes";
import { AUTOMATIC_HEADERS } from "@/lib/overdue";
import { earlierMailsFilter } from "@/lib/sender-history";
import type { EmailSummary } from "@/model/jmap";
import { emailGet, emailQuery, emailSet, matches } from "./emails";
import { applyPatch } from "./methods";
import { createDemoServer } from "./server";
import { createStore, type StoredEmail } from "./store";

const mail = (fields: Partial<StoredEmail>): StoredEmail => ({
  id: "m",
  accountId: "jonas",
  threadId: "t",
  mailboxIds: { "jonas-inbox": true },
  keywords: {},
  receivedAt: "2026-10-29T10:00:00Z",
  messageId: null,
  ...fields,
});

describe("matches", () => {
  it("reads folders, keywords and operators", () => {
    const unread = mail({ subject: "Rechnung 117" });
    const filter = {
      operator: "AND",
      conditions: [{ inMailbox: "jonas-inbox" }, { notKeyword: "$seen" }],
    };
    expect(matches(unread, filter)).toBe(true);
    expect(matches({ ...unread, keywords: { $seen: true } }, filter)).toBe(false);
    expect(matches(unread, { operator: "NOT", conditions: [{ subject: "rechnung" }] })).toBe(false);
  });

  it("finds earlier mail with an address in quotes, as Stalwart does („Erster Kontakt“)", () => {
    const earlier = mail({ from: [{ name: "Petra Keller", email: "petra@keller-elektro.test" }] });
    const filter = (address: string) => earlierMailsFilter(address, "2026-10-30T00:00:00Z");
    expect(matches(earlier, filter("petra@keller-elektro.test"))).toBe(true);
    expect(matches(earlier, filter("keller@keller-elektro.test"))).toBe(false);
    expect(
      matches(earlier, earlierMailsFilter("petra@keller-elektro.test", earlier.receivedAt)),
    ).toBe(false);
  });
});

describe("assignments in the demo (JMAP Object Metadata)", () => {
  const NS = ASSIGNMENT_NAMESPACE;
  const assigned = mail({ metadata: { [NS]: { assignee: "anna", state: "done" } } });

  it("filters on a value and on its presence", () => {
    const toAnna = { metadataTextEquals: { path: `${NS}/assignee`, value: "anna" } };
    expect(matches(assigned, toAnna)).toBe(true);
    expect(matches(mail({}), toAnna)).toBe(false);
    expect(matches(assigned, { metadataExists: `${NS}/state` })).toBe(true);
    expect(matches(mail({}), { metadataExists: `${NS}/state` })).toBe(false);
  });

  it("gives the namespace asked for under metadata, and stores the whole namespace", () => {
    const store = { ...createStore(), user: "jonas" };
    const [id] = [...store.emails.keys()];
    emailSet(
      store,
      {
        accountId: store.emails.get(id!)!.accountId,
        update: {
          [id!]: { [`metadata/${NS}`]: { assignee: "anna" } },
        },
      },
      new Map(),
    );
    const { list } = emailGet(store, {
      accountId: store.emails.get(id!)!.accountId,
      ids: [id],
      properties: ["subject", `metadata/${NS}`],
    }) as { list: Record<string, unknown>[] };
    expect(list[0]!.metadata).toEqual({ [NS]: { assignee: "anna" } });
  });
});

describe("interne Notizen und Fristen in der Demo", () => {
  it("behält eine Notiz neben der Zuweisung und gibt der Liste, was sie für beides fragt", () => {
    const store = { ...createStore(), user: "jonas" };
    const [id, stored] = [...store.emails].find(([, email]) => email.accountId !== "jonas")!;
    const { accountId } = stored;
    const note = { id: "n1", by: "anna", at: "2026-12-01T10:00:00Z", text: "Kulanz" };
    const change = (patch: Record<string, unknown>) =>
      emailSet(store, { accountId, update: { [id]: patch } }, new Map());
    const read = () =>
      (
        emailGet(store, { accountId, ids: [id], properties: SUMMARY_PROPERTIES }) as unknown as {
          list: EmailSummary[];
        }
      ).list[0]!;
    change(assignmentPatch({ assignee: "anna", done: false }));
    change(notePatch("n1", note));
    expect(notesOf(read())).toEqual([note]);
    expect(assignmentOf(read()).assignee).toBe("anna");
    expect(AUTOMATIC_HEADERS.every((name) => name in read())).toBe(true);
    change(notePatch("n1", null));
    expect(notesOf(read())).toEqual([]);
  });

  it("antwortet der App beim Start: nirgends ist eine Frist gesetzt", async () => {
    const serve = createDemoServer({ ...createStore(), user: "jonas" }, "https://demo.test");
    const answer = await serve(new Request("https://demo.test/api/company/open-deadlines"));
    expect(await answer?.json()).toEqual({ deadlines: {} });
  });
});

describe("a new mail from Email/set create", () => {
  it("numbers the parts without a partId in the order they come, from 1", () => {
    const store = { ...createStore(), user: "jonas" };
    const created = new Map<string, string>();
    emailSet(
      store,
      {
        accountId: "jonas",
        create: {
          k: {
            mailboxIds: { "jonas-drafts": true },
            bodyValues: { text: { value: "Hallo" }, html: { value: "<p>Hallo</p>" } },
            bodyStructure: {
              type: "multipart/mixed",
              subParts: [
                { partId: "text", type: "text/plain" },
                { blobId: "b1", type: "image/png", name: "a.png", disposition: "attachment" },
                {
                  type: "multipart/related",
                  subParts: [
                    { blobId: "b2", type: "image/png", name: "b.png", disposition: "inline" },
                    { partId: "html", type: "text/html" },
                  ],
                },
              ],
            },
          },
        },
      },
      created,
    );
    const email = store.emails.get(created.get("k")!)!;
    const parts = email as unknown as {
      bodyStructure: { partId: string | null };
      attachments: { partId: string | null; blobId: string }[];
      textBody: { partId: string | null }[];
      htmlBody: { partId: string | null }[];
    };
    expect(parts.bodyStructure.partId).toBeNull();
    expect(parts.attachments.map((part) => [part.blobId, part.partId])).toEqual([
      ["b1", "1"],
      ["b2", "2"],
    ]);
    expect(parts.textBody.map((part) => part.partId)).toEqual(["text"]);
    expect(parts.htmlBody.map((part) => part.partId)).toEqual(["html"]);
  });
});

describe("applyPatch", () => {
  it("sets and removes one keyword or folder", () => {
    const patched = applyPatch(mail({ keywords: { $flagged: true } }), {
      "keywords/$seen": true,
      "keywords/$flagged": null,
      "mailboxIds/jonas-inbox": null,
      "mailboxIds/jonas-Archiv": true,
    });
    expect(patched.keywords).toEqual({ $seen: true });
    expect(patched.mailboxIds).toEqual({ "jonas-Archiv": true });
  });
});

describe("emailQuery", () => {
  it("sorts newest first and pages", () => {
    const store = { ...createStore(Date.parse("2026-10-29T12:00:00Z")), user: "jonas" };
    const all = emailQuery(store, { accountId: "jonas", filter: { inMailbox: "jonas-inbox" } });
    const page = emailQuery(store, {
      accountId: "jonas",
      filter: { inMailbox: "jonas-inbox" },
      position: 1,
      limit: 2,
    });
    expect(page.ids).toEqual((all.ids as string[]).slice(1, 3));
    expect(page.total).toBe(all.total);
  });
});

describe("emailSet", () => {
  it("creates the composer's mail with its attachment", () => {
    const store = { ...createStore(), user: "jonas" };
    store.blobs.set("b1", new Blob(["%PDF"], { type: "application/pdf" }));
    const created = new Map<string, string>();
    const result = emailSet(
      store,
      {
        accountId: "jonas",
        create: {
          draft: {
            mailboxIds: { "jonas-drafts": true },
            subject: "Angebot",
            bodyValues: { text: { value: "Hallo Petra" }, html: { value: "<p>Hallo Petra</p>" } },
            bodyStructure: {
              type: "multipart/mixed",
              subParts: [
                {
                  type: "multipart/alternative",
                  subParts: [
                    { partId: "text", type: "text/plain" },
                    { partId: "html", type: "text/html" },
                  ],
                },
                { blobId: "b1", name: "a.pdf", type: "application/pdf", disposition: "attachment" },
              ],
            },
          },
        },
      },
      created,
    );
    const email = store.emails.get(created.get("draft")!)!;
    expect(result.created).toHaveProperty("draft");
    expect(email.preview).toBe("Hallo Petra");
    expect(email.hasAttachment).toBe(true);
    expect((email.attachments as { size: number }[])[0]!.size).toBe(4);
    expect((email.htmlBody as { partId: string }[])[0]!.partId).toBe("html");
  });
});
