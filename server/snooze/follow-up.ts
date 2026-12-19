/**
 * "Erinnern, wenn keine Antwort kommt": a Wiedervorlage for a sent mail. It stays in Sent; if no
 * answer has come by the time, it comes to the inbox as well – unread and marked
 * `kontext.resurfaced`, like a mail back from Wiedervorlage.
 *
 * What counts as an answer: a mail naming the sent one's Message-ID in `In-Reply-To` or
 * `References` (RFC 5322 §3.6.4), not from the sender's own address. Only the sent mail's
 * conversation is searched (`threadId`, `Thread/get`, RFC 8621 §3): Stalwart puts a mail there only
 * if it references a Message-ID of the conversation and has the same subject without "Re:"
 * (`find_thread_id` in crates/email/src/message/ingest.rs), so every answer that keeps the
 * subject is in it. An `Email/query` with a `header` filter (RFC 8621 §4.4.1) would be the
 * alternative, but how the value is matched there is left to the server; comparing the headers
 * here is unambiguous.
 */
import { type Call, RESURFACED, type Snooze } from "./snooze";

type Address = { name: string | null; email: string };

type SentMail = {
  id: string;
  mailboxIds: Record<string, boolean>;
  keywords: Record<string, boolean>;
  subject: string | null;
  from: Address[] | null;
  to: Address[] | null;
  messageId: string[] | null;
};

export type ThreadMail = {
  id: string;
  from: Address[] | null;
  keywords: Record<string, boolean>;
  inReplyTo: string[] | null;
  references: string[] | null;
};

/** What the notice may name: whom the mail went to, and its subject. */
export type Unanswered = { subject: string | null; to: Address[] };

const addressesOf = (list: Address[] | null) =>
  new Set((list ?? []).map((address) => address.email.toLowerCase()));

/**
 * Whether a mail of the conversation answers the sent one: it names its Message-ID, is no draft
 * and does not come from the sender – a second mail of one's own (or of a colleague from the same
 * shared mailbox) is no answer.
 */
export const answered = (
  sent: Pick<SentMail, "id" | "from" | "messageId">,
  thread: ThreadMail[],
) => {
  const ids = new Set(sent.messageId ?? []);
  const own = addressesOf(sent.from);
  return thread.some(
    (mail) =>
      mail.id !== sent.id &&
      !mail.keywords.$draft &&
      ![...addressesOf(mail.from)].some((email) => own.has(email)) &&
      [...(mail.inReplyTo ?? []), ...(mail.references ?? [])].some((id) => ids.has(id)),
  );
};

/** Inbox, Sent, the sent mail and every mail of its conversation, in one request. */
const lookUp = async (call: Call, { accountId, emailId }: Snooze) => {
  const [inbox, sentBox, got, , thread] = await call<{
    ids?: string[];
    list?: (SentMail & ThreadMail)[];
  }>([
    ["Mailbox/query", { accountId, filter: { role: "inbox" } }, "i"],
    ["Mailbox/query", { accountId, filter: { role: "sent" } }, "s"],
    [
      "Email/get",
      {
        accountId,
        ids: [emailId],
        properties: ["mailboxIds", "keywords", "subject", "from", "to", "messageId", "threadId"],
      },
      "e",
    ],
    [
      "Thread/get",
      { accountId, "#ids": { resultOf: "e", name: "Email/get", path: "/list/*/threadId" } },
      "t",
    ],
    [
      "Email/get",
      {
        accountId,
        "#ids": { resultOf: "t", name: "Thread/get", path: "/list/*/emailIds" },
        properties: ["from", "keywords", "inReplyTo", "references"],
      },
      "r",
    ],
  ]);
  return {
    inboxId: inbox?.ids?.[0],
    sentId: sentBox?.ids?.[0],
    mail: got?.list?.[0],
    thread: thread?.list,
  };
};

/**
 * Brings a sent mail without answer to the inbox. Null when there is nothing to remind of: an
 * answer came, or the mail is gone or no longer in Sent (taken back, deleted, moved on).
 */
export const remind = async (call: Call, snooze: Snooze): Promise<Unanswered | null> => {
  const { inboxId, sentId, mail, thread } = await lookUp(call, snooze);
  if (!inboxId) throw new Error("Kein Posteingang");
  if (!mail || !sentId || !mail.mailboxIds[sentId] || mail.keywords.$draft) return null;
  // Without the conversation it cannot be told whether an answer came: tried again next time.
  if (!thread) throw new Error("Thread/get");
  if (answered({ ...mail, id: snooze.emailId }, thread)) return null;
  const [set] = await call<{ notUpdated?: Record<string, { description?: string }> }>([
    [
      "Email/set",
      {
        accountId: snooze.accountId,
        update: {
          // In addition to Sent: it stays where it was sent from, and shows up in the inbox.
          [snooze.emailId]: {
            [`mailboxIds/${inboxId}`]: true,
            "keywords/$seen": null,
            [`keywords/${RESURFACED}`]: true,
          },
        },
      },
      "u",
    ],
  ]);
  const failed = set?.notUpdated?.[snooze.emailId];
  if (!set || failed) throw new Error(failed?.description ?? "Email/set");
  return { subject: mail.subject, to: mail.to ?? [] };
};
