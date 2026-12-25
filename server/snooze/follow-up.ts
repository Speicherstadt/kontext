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
import { findMerged } from "../merged-mail";
import { assertSees, type Call, RESURFACED, type Sees, type Snooze } from "./snooze";

/** Header property for `Auto-Submitted`: an out-of-office reply sets it to "auto-replied". */
const AUTO_SUBMITTED = "header:Auto-Submitted:asText";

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
  /** `Auto-Submitted` (RFC 3834 §5), as JMAP gives a header asked for by name (RFC 8621 §4.1.3). */
  [AUTO_SUBMITTED]?: string | null;
};

/** What the notice may name: whom the mail went to, and its subject. */
export type Unanswered = {
  /** Its id now, as in `WokenMail` (snooze.ts). */
  id: string;
  subject: string | null;
  to: Address[];
};

const addressesOf = (list: Address[] | null) =>
  new Set((list ?? []).map((address) => address.email.toLowerCase()));

/**
 * An automatic mail – out of office, a delivery report – is no answer: Stalwart's vacation reply
 * names the Message-ID and lands in the conversation ("Auto: " is cut from the subject), but the
 * person has not answered. RFC 3834 §5: every value other than "no" marks a mail as automatic.
 */
const automatic = (mail: ThreadMail) => {
  const value = mail[AUTO_SUBMITTED]?.split(";")[0]?.trim().toLowerCase();
  return !!value && value !== "no";
};

/**
 * Whether a mail of the conversation answers the sent one: it names its Message-ID, is no draft,
 * not automatic and does not come from the sender – a second mail of one's own (or of a colleague
 * from the same shared mailbox) is no answer.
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
      !automatic(mail) &&
      ![...addressesOf(mail.from)].some((email) => own.has(email)) &&
      [...(mail.inReplyTo ?? []), ...(mail.references ?? [])].some((id) => ids.has(id)),
  );
};

/** Inbox, Sent, the sent mail and every mail of its conversation, in one request. */
const lookUp = async (call: Call, accountId: string, emailId: string) => {
  const [inbox, sentBox, scheduledBox, got, , thread] = await call<{
    ids?: string[];
    list?: (SentMail & ThreadMail)[];
  }>([
    ["Mailbox/query", { accountId, filter: { role: "inbox" } }, "i"],
    ["Mailbox/query", { accountId, filter: { role: "sent" } }, "s"],
    ["Mailbox/query", { accountId, filter: { role: "scheduled" } }, "p"],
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
        properties: ["from", "keywords", "inReplyTo", "references", AUTO_SUBMITTED],
      },
      "r",
    ],
  ]);
  // An open question is no "gone": thrown, so the time is kept.
  if (!inbox?.ids || !sentBox?.ids || !scheduledBox?.ids || !got?.list)
    throw new Error("Postfach nicht lesbar");
  return {
    inboxId: inbox.ids[0],
    sentId: sentBox.ids[0],
    scheduledId: scheduledBox.ids[0],
    mail: got.list[0],
    thread: thread?.list,
  };
};

/** `createdAt`: when it was first stored, right after sending. */
type Reminder = Snooze & { createdAt: Date };

/** How far the clocks of Stalwart and Kontext may differ, and how long sending may take. */
const AROUND_MS = 60 * 60_000;

/**
 * The same for the mail under the id it has now, if its conversation was merged with another
 * (merged-mail.ts). Sent can hold tens of thousands of mails, so only those that arrived around the
 * time the reminder was stored are searched: the app stores it right after creating the mail, also
 * for a scheduled one, and neither filing nor merging changes `receivedAt`.
 */
const lookUpMerged = async (call: Call, { accountId, emailId, createdAt }: Reminder) => {
  const found = await lookUp(call, accountId, emailId);
  if (found.mail) return found;
  const at = (ms: number) => new Date(createdAt.getTime() + ms).toISOString();
  const around = { after: at(-AROUND_MS), before: at(AROUND_MS) };
  const merged = await findMerged(call, { accountId, emailId }, around, ["id"]);
  if (!merged) return found;
  const now = await lookUp(call, accountId, merged.id);
  if (!now.mail) throw new Error("Mail gerade nicht lesbar");
  return now;
};

/**
 * Brings a sent mail without answer to the inbox. Null when there is nothing to remind of: an
 * answer came, or the mail is gone or no longer in Sent (taken back, deleted, moved on). Throws like
 * `wake` when that stays open.
 */
export const remind = async (
  call: Call,
  snooze: Reminder,
  sees?: Sees,
): Promise<Unanswered | null> => {
  const { inboxId, sentId, scheduledId, mail, thread } = await lookUpMerged(call, snooze);
  if (!inboxId) throw new Error("Kein Posteingang");
  // Noch in „Geplant“ (der Versand verzögert sich, server/scheduled): beim nächsten Mal.
  if (scheduledId && mail?.mailboxIds[scheduledId]) throw new Error("Noch nicht gesendet");
  if (mail?.keywords.$draft) return null;
  if (!mail || !sentId || !mail.mailboxIds[sentId]) {
    await assertSees(sees, ["sent", "scheduled"]);
    return null;
  }
  // Without the conversation it cannot be told whether an answer came: tried again next time.
  if (!thread) throw new Error("Thread/get");
  if (answered(mail, thread)) return null;
  const [set] = await call<{ notUpdated?: Record<string, { description?: string }> }>([
    [
      "Email/set",
      {
        accountId: snooze.accountId,
        update: {
          // In addition to Sent: it stays where it was sent from, and shows up in the inbox.
          [mail.id]: {
            [`mailboxIds/${inboxId}`]: true,
            "keywords/$seen": null,
            [`keywords/${RESURFACED}`]: true,
          },
        },
      },
      "u",
    ],
  ]);
  const failed = set?.notUpdated?.[mail.id];
  if (!set || failed) throw new Error(failed?.description ?? "Email/set");
  return { id: mail.id, subject: mail.subject, to: mail.to ?? [] };
};
