import { describe, expect, it } from "vitest";
import { ASSIGNMENT_NAMESPACE } from "@/lib/assignment";
import { earlierMailsFilter } from "@/lib/first-contact";
import { emailGet, emailQuery, emailSet, matches } from "./emails";
import { applyPatch } from "./methods";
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
