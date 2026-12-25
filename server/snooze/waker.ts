/**
 * Brings Wiedervorlagen back when they are due, also with Kontext closed: every minute, with the
 * token of a sign-in session that can write in the mailbox – of who put the mail away, else of a
 * colleague – and tells who put it away by push. A reminder for a sent mail (follow-up.ts) comes
 * back the same way, unless an answer came.
 */
import type { Grants } from "../auth";
import type { Env } from "../env";
import { onStalwart } from "../jmap";
import type { Notice } from "../push/pusher";
import { remind, type Unanswered } from "./follow-up";
import { type Call, type Snooze, wake } from "./snooze";
import type { DueSnooze, SnoozeStore } from "./store";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];

type JmapSession = {
  apiUrl: string;
  accounts: Record<string, { isReadOnly?: boolean }>;
};

/** Where a notice leads: the mail in the inbox. One tag per mail, so a newer notice replaces it. */
const inboxLink = (snooze: Snooze) => ({
  url: `/mail/${encodeURIComponent(snooze.accountId)}/inbox?email=${encodeURIComponent(snooze.emailId)}`,
  tag: `mail-${snooze.emailId}`,
});

/** The notification for a mail that is back. */
export const backNotice = (
  snooze: Snooze,
  /** Null: say only that it is back, not what it is. */
  mail: { subject: string | null; from: { name: string | null; email: string }[] } | null,
): Notice => ({
  title: mail
    ? `Wiedervorlage: ${mail.from[0]?.name || mail.from[0]?.email || "Mail"}`
    : "Wiedervorlage",
  body: mail ? (mail.subject ?? "") : "Eine Mail ist wieder im Posteingang.",
  ...inboxLink(snooze),
});

/** The notification for a sent mail nobody answered (follow-up.ts). */
export const noReplyNotice = (
  snooze: Snooze,
  /** Null: say only that a mail is back, not to whom it went. */
  mail: Omit<Unanswered, "id"> | null,
): Notice => ({
  title: mail
    ? `Keine Antwort: ${mail.to[0]?.name || mail.to[0]?.email || "Mail"}`
    : "Keine Antwort",
  body: mail ? (mail.subject ?? "") : "Eine gesendete Mail ist wieder im Posteingang.",
  ...inboxLink(snooze),
});

/**
 * Brings one mail back; the notice to send, or null when there was nothing to bring back. The
 * notice leads to the mail under the id it has now.
 */
const bringBack = async (call: Call, snooze: DueSnooze, own: boolean): Promise<Notice | null> => {
  if (snooze.noReply) {
    const mail = await remind(call, snooze);
    return mail && noReplyNotice({ ...snooze, emailId: mail.id }, own ? mail : null);
  }
  const mail = await wake(call, snooze);
  return mail && backNotice({ ...snooze, emailId: mail.id }, own ? mail : null);
};

export const createSnoozeWaker = ({
  env,
  grants,
  store,
  notify,
  now = () => new Date(),
}: {
  env: Env;
  grants: Pick<Grants, "accessToken">;
  store: Pick<SnoozeStore, "due" | "remove" | "sessionsFor">;
  notify: (memberIds: string[], notice: Notice) => Promise<void>;
  now?: () => Date;
}) => {
  /** JMAP calls in this account with the session's token, if it may write there. */
  const callerFor = async (sessionId: string, accountId: string): Promise<Call | null> => {
    const token = await grants.accessToken(sessionId);
    if (!token) return null;
    const auth = { authorization: `Bearer ${token}` };
    const response = await fetch(`${env.STALWART_URL}/jmap/session`, { headers: auth });
    if (!response.ok) return null;
    const session = (await response.json()) as JmapSession;
    const account = session.accounts[accountId];
    if (!account || account.isReadOnly) return null;
    return async <T>(calls: unknown[]) => {
      const answer = await fetch(onStalwart(env.STALWART_URL, session.apiUrl), {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ using: USING, methodCalls: calls }),
      });
      if (!answer.ok) throw new Error(`JMAP ${answer.status}`);
      const { methodResponses } = (await answer.json()) as { methodResponses: [string, T][] };
      return methodResponses.map(([name, result]) => (name === "error" ? undefined : result));
    };
  };

  const wakeOne = async (snooze: DueSnooze) => {
    for (const { sessionId, userId } of await store.sessionsFor(snooze.userId)) {
      const call = await callerFor(sessionId, snooze.accountId).catch(() => null);
      if (!call) continue;
      // Brought back by a colleague: the one who put it away may have lost the mailbox since, so
      // the notice names neither sender nor subject.
      const notice = await bringBack(call, snooze, userId === snooze.userId);
      await store.remove(snooze.accountId, [snooze.emailId]);
      if (notice) await notify([snooze.by], notice);
      return;
    }
    // Nobody signed in who may write there: it stays due and is tried again next time.
  };

  // let: Sperre über die Takte hinweg, ein Durchgang, der noch läuft, lässt den nächsten aus
  let running = false;
  return {
    /** Everything due; a tick still at work skips the next. */
    tick: async () => {
      if (running) return;
      running = true;
      try {
        for (const snooze of await store.due(now())) {
          await wakeOne(snooze).catch((error: Error) =>
            console.warn(`Wiedervorlage ${snooze.emailId}: ${error.message}`),
          );
        }
      } finally {
        running = false;
      }
    },
  };
};
