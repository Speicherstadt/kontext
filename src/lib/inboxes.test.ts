import { describe, expect, it } from "vitest";
import type { EmailSummary, Mailbox } from "@/model/jmap";
import {
  bySnooze,
  type Feed,
  foldersWithRole,
  type Inbox,
  mergeFeeds,
  pinResurfaced,
  resurfacedFilter,
} from "./inboxes";
import type { MailAccount } from "./mail-accounts";

const account = (id: string, name: string, isPersonal: boolean): MailAccount => ({
  id,
  name,
  isPersonal,
  isReadOnly: false,
  kind: isPersonal ? "own" : "shared",
});
const inbox = (a: MailAccount): Inbox => ({ account: a, mailbox: { id: "i" } as Mailbox });
const mail = (id: string, hour: number): EmailSummary =>
  ({ id, receivedAt: `2026-10-23T${String(hour).padStart(2, "0")}:00:00Z` }) as EmailSummary;
const feed = (emails: EmailSummary[], hasMore = false): Feed => ({
  emails,
  hasMore,
  pending: false,
  fetching: false,
  fetchMore: () => {},
  total: emails.length,
});

const own = account("d", "jonas@weber.test", true);
const info = account("b", "info@weber.test", false);

describe("mergeFeeds", () => {
  it("sorts all mails newest first and labels the shared ones", () => {
    const rows = mergeFeeds([inbox(own), inbox(info)], {
      d: feed([mail("a", 12), mail("b", 8)]),
      b: feed([mail("c", 10)]),
    });
    expect(rows.map((r) => r.email.id)).toEqual(["a", "c", "b"]);
    expect(rows.map((r) => r.account.label)).toEqual(["", "info@weber.test", ""]);
  });
  it("holds back older mails while another account still has pages to load", () => {
    const rows = mergeFeeds([inbox(own), inbox(info)], {
      d: feed([mail("a", 12), mail("b", 6)]),
      b: feed([mail("c", 11), mail("e", 9)], true),
    });
    // info@ may still have mails between 9:00 and 6:00, so "b" waits.
    expect(rows.map((r) => r.email.id)).toEqual(["a", "c", "e"]);
  });
  it("copes with accounts that have not answered yet", () => {
    expect(mergeFeeds([inbox(own), inbox(info)], { d: feed([mail("a", 12)]) })).toHaveLength(1);
  });
});

describe("mergeFeeds in another order", () => {
  const flagged = (id: string, hour: number) =>
    ({ ...mail(id, hour), keywords: { $flagged: true } }) as EmailSummary;
  const plain = (id: string, hour: number) => ({ ...mail(id, hour), keywords: {} }) as EmailSummary;

  it("merges the accounts' lists in the chosen order", () => {
    const rows = mergeFeeds(
      [inbox(own), inbox(info)],
      { d: feed([flagged("a", 6), plain("b", 12)]), b: feed([flagged("c", 9), plain("e", 10)]) },
      "flagged",
    );
    expect(rows.map((r) => r.email.id)).toEqual(["c", "a", "b", "e"]);
  });
  it("keeps each account's order and waits for an account with more to load", () => {
    const rows = mergeFeeds(
      [inbox(own), inbox(info)],
      { d: feed([flagged("a", 6), plain("b", 12)]), b: feed([flagged("c", 9)], true) },
      "flagged",
    );
    // info@'s next page may hold a flagged mail newer than "a": "a" waits for it.
    expect(rows.map((r) => r.email.id)).toEqual(["c"]);
  });
  it("ranks categories by each account's own list", () => {
    const tagged = (id: string, hour: number, keyword: string) =>
      ({ ...mail(id, hour), keywords: { [keyword]: true } }) as EmailSummary;
    const rows = mergeFeeds(
      [inbox(own), inbox(info)],
      { d: feed([tagged("a", 6, "privat"), plain("b", 12)]), b: feed([tagged("c", 9, "privat")]) },
      "category",
      (accountId) => (accountId === "d" ? ["privat"] : []),
    );
    expect(rows.map((r) => r.email.id)).toEqual(["a", "b", "c"]);
  });
  it("ranks a mail with several categories as the server does, one comparator per category", () => {
    // The server sorts by hasKeyword per category in turn (RFC 8620 §5.5): a mail with both
    // categories comes before a newer one with only the first; the merge must agree with that.
    const tagged = (id: string, hour: number, keywords: string[]) =>
      ({
        ...mail(id, hour),
        keywords: Object.fromEntries(keywords.map((k) => [k, true])),
      }) as EmailSummary;
    const rows = mergeFeeds(
      [inbox(own), inbox(info)],
      {
        d: feed([tagged("both", 6, ["eilig", "privat"]), tagged("first", 12, ["eilig"])]),
        b: feed([tagged("other", 9, ["eilig"])]),
      },
      "category",
      () => ["eilig", "privat"],
    );
    expect(rows.map((r) => r.email.id)).toEqual(["both", "first", "other"]);
  });
});

describe("pinResurfaced", () => {
  const headings = { back: "Wieder vorgelegt", rest: "Weitere" };
  const row = (id: string): { email: EmailSummary; section?: string } => ({ email: mail(id, 9) });

  it("puts what came back on top, each part under its heading, without doubles", () => {
    const rows = pinResurfaced([row("a")], [row("b"), row("a"), row("c")], headings);
    expect(rows.map((r) => [r.email.id, r.section])).toEqual([
      ["a", "Wieder vorgelegt"],
      ["b", "Weitere"],
      ["c", undefined],
    ]);
  });

  it("leaves the list alone when nothing came back", () => {
    const listed = [row("b")];
    expect(pinResurfaced([], listed, headings)).toBe(listed);
  });
});

describe("resurfacedFilter", () => {
  it("asks for the unread mails of the inbox that carry the keyword", () => {
    expect(resurfacedFilter("i", "kontext.resurfaced").search.conditions).toEqual([
      { inMailbox: "i" },
      { hasKeyword: "kontext.resurfaced" },
      { notKeyword: "$seen" },
    ]);
  });
});

describe("pinResurfaced over several accounts", () => {
  it("keeps another account's mail that has the same id as one that came back", () => {
    // Stalwart counts ids per account: info@'s mail "a" is not jonas's mail "a".
    const back = mergeFeeds([inbox(info)], { b: feed([mail("a", 9)]) });
    const listed = mergeFeeds([inbox(own), inbox(info)], {
      d: feed([mail("a", 12)]),
      b: feed([mail("a", 9)]),
    });
    const rows = pinResurfaced(back, listed, { back: "Wieder vorgelegt", rest: "Weitere" });
    expect(rows.map((r) => [r.account.id, r.email.id])).toEqual([
      ["b", "a"],
      ["d", "a"],
    ]);
  });
});

describe("foldersWithRole", () => {
  const box = (id: string, role: string | null) => ({ id, role }) as Mailbox;
  const handed = account("h", "max@weber.test", false);
  const mailboxes = {
    d: [box("d-in", "inbox"), box("d-sent", "sent")],
    b: [box("b-in", "inbox"), box("b-sent", "sent"), box("b-x", null)],
    // Ohne Gesendet, etwa ein übergebenes Postfach, das nie gesendet hat.
    h: [box("h-in", "inbox")],
  };

  it("takes the folder with the role from every mailbox, in their order", () => {
    const sent = foldersWithRole([own, info, handed], mailboxes, "sent");
    expect(sent.map(({ account, mailbox }) => [account.id, mailbox.id])).toEqual([
      ["d", "d-sent"],
      ["b", "b-sent"],
    ]);
  });

  it("leaves out mailboxes whose folders are not loaded yet", () => {
    expect(foldersWithRole([own, info], { d: mailboxes.d }, "inbox")).toHaveLength(1);
  });
});

describe("bySnooze", () => {
  it("puts what comes back first on top and mails without a known time last", () => {
    const rows = [
      { id: "week", snoozedUntil: "2026-12-22T07:00:00Z" },
      { id: "unknown" },
      { id: "tomorrow", snoozedUntil: "2026-12-16T07:00:00Z" },
      { id: "evening", snoozedUntil: "2026-12-15T17:00:00Z" },
    ];
    expect(bySnooze(rows).map(({ id }) => id)).toEqual(["evening", "tomorrow", "week", "unknown"]);
    // Die Liste selbst bleibt, wie sie war.
    expect(rows[0]!.id).toBe("week");
  });
});
