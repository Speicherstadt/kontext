// @vitest-environment node
import { describe, expect, it } from "vitest";
import { answered, remind, type ThreadMail } from "./follow-up";
import { type Call, RESURFACED } from "./snooze";

const createdAt = new Date("2026-10-24T10:00:00Z");
const reminder = {
  accountId: "a",
  emailId: "m1",
  until: "",
  by: "jonas",
  noReply: true,
  createdAt,
};

type Mail = typeof sent;
const sent = {
  id: "m1",
  mailboxIds: { sent: true } as Record<string, boolean>,
  keywords: { $seen: true } as Record<string, boolean>,
  subject: "Angebot Heizung",
  from: [{ name: "Jonas", email: "jonas@weber-haustechnik.test" }],
  to: [{ name: "Markus Klein", email: "markus@example.com" }],
  messageId: ["angebot-1@weber-haustechnik.test"],
  threadId: "t1",
};

const answer: ThreadMail = {
  id: "m2",
  from: [{ name: "Markus Klein", email: "markus@example.com" }],
  keywords: {},
  inReplyTo: ["angebot-1@weber-haustechnik.test"],
  references: ["angebot-1@weber-haustechnik.test"],
};

/** A JMAP account with inbox and Sent, the sent mail (or none) and its conversation. */
const account = (mail: Mail | null, others: ThreadMail[]) => {
  const sets: unknown[] = [];
  const call: Call = async <T>(calls: unknown[]) =>
    (calls as [string, Record<string, unknown>, string][]).map(([name, args, id]) => {
      if (name === "Mailbox/query") return { ids: [(args.filter as { role: string }).role] };
      if (name === "Email/query") return { ids: [] };
      if (name === "Email/get" && id === "e") return { list: mail ? [mail] : [] };
      if (name === "Thread/get") return { list: mail ? [{ id: "t1", emailIds: ["m1"] }] : [] };
      if (name === "Email/get")
        return { list: mail ? [{ ...mail, inReplyTo: null }, ...others] : [] };
      sets.push(args.update);
      return { updated: { m1: null } };
    }) as T[];
  return { call, sets };
};

describe("remind", () => {
  it("brings a sent mail without answer to the inbox as well, unread and marked", async () => {
    const { call, sets } = account(sent, []);
    expect(await remind(call, reminder)).toEqual({
      id: "m1",
      subject: "Angebot Heizung",
      to: sent.to,
    });
    expect(sets).toEqual([
      {
        m1: { "mailboxIds/inbox": true, "keywords/$seen": null, [`keywords/${RESURFACED}`]: true },
      },
    ]);
  });

  it("leaves it in Sent when an answer came", async () => {
    const { call, sets } = account(sent, [answer]);
    expect(await remind(call, reminder)).toBeNull();
    expect(sets).toEqual([]);
  });

  it("waits while the mail still lies in Geplant, instead of forgetting the reminder", async () => {
    const { call, sets } = account({ ...sent, mailboxIds: { scheduled: true } }, []);
    await expect(remind(call, reminder)).rejects.toThrow("Noch nicht gesendet");
    expect(sets).toEqual([]);
  });

  it("leaves a mail alone that was taken back, moved on or is gone", async () => {
    const elsewhere: (Mail | null)[] = [
      { ...sent, mailboxIds: { drafts: true }, keywords: { $draft: true } },
      { ...sent, mailboxIds: { archive: true } },
      null,
    ];
    for (const mail of elsewhere) {
      const { call, sets } = account(mail, []);
      expect(await remind(call, reminder)).toBeNull();
      expect(sets).toEqual([]);
    }
  });
});

describe("answered", () => {
  it("does not count an out-of-office reply, but a mail marked as written by a person", () => {
    const away = { ...answer, "header:Auto-Submitted:asText": " auto-replied" };
    const report = { ...answer, "header:Auto-Submitted:asText": "auto-generated; owner-email=x@y" };
    expect(answered(sent, [away, report])).toBe(false);
    expect(answered(sent, [{ ...answer, "header:Auto-Submitted:asText": "no" }])).toBe(true);
    expect(answered(sent, [{ ...answer, "header:Auto-Submitted:asText": null }])).toBe(true);
  });

  it("counts a mail that names the sent one in In-Reply-To or References", () => {
    expect(answered(sent, [answer])).toBe(true);
    expect(answered(sent, [{ ...answer, inReplyTo: null }])).toBe(true);
    expect(answered(sent, [{ ...answer, references: null }])).toBe(true);
  });

  it("does not count the own mails, drafts or mails about something else", () => {
    // A second mail of one's own in the conversation ("Hast du das bekommen?").
    const ownAgain = { ...answer, from: [{ name: null, email: "Jonas@weber-haustechnik.test" }] };
    // An answer still being written in the same mailbox.
    const draft = { ...answer, keywords: { $draft: true } };
    // In the conversation, but an answer to an earlier mail.
    const earlier = { ...answer, inReplyTo: ["frueher@example.com"], references: null };
    expect(answered(sent, [ownAgain, draft, earlier])).toBe(false);
    expect(answered(sent, [])).toBe(false);
  });
});
