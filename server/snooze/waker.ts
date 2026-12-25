/**
 * Brings Wiedervorlagen back when they are due, also with Kontext closed: every minute, with the
 * token of a sign-in session that can write in the mailbox – of who put the mail away, else of a
 * colleague; one that fails or does not see enough leaves it to the next – and tells who put it
 * away by push. A reminder for a sent mail (follow-up.ts) comes back the same way, unless an answer
 * came.
 */
import { createFoldersOf, isMember, type JmapSessionAccount } from "../account-rights";
import type { Grants } from "../auth";
import type { Env } from "../env";
import { onStalwart } from "../jmap";
import type { Notice } from "../push/pusher";
import { remind, type Unanswered } from "./follow-up";
import { type Call, type Sees, type Snooze, UNDECIDED, wake } from "./snooze";
import type { DueSnooze, SnoozeStore } from "./store";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];

type JmapSession = {
  apiUrl: string;
  accounts: Record<string, JmapSessionAccount & { isReadOnly?: boolean }>;
};

/** Eine Anmeldung bei Stalwart und die Konten, die sie sieht. */
type SignIn = { authorization: string; apiUrl: string; accounts: JmapSession["accounts"] };

type Access = { call: Call; sees: Sees };

/** Fragt je Schlüssel nur einmal. */
const once = <T>(ask: (key: string) => Promise<T>) => {
  const answers = new Map<string, Promise<T>>();
  return (key: string): Promise<T> => {
    const answer = answers.get(key) ?? ask(key);
    answers.set(key, answer);
    return answer;
  };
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

/** The owner and members see every folder; for anyone else each one is shared by itself. */
const createSees =
  (account: JmapSessionAccount, accountId: string, apiUrl: string, authorization: string): Sees =>
  async (role) => {
    if (account.isPersonal || isMember(account)) return true;
    const folders = (await createFoldersOf(apiUrl, authorization)([accountId]))[accountId];
    return Boolean(
      folders?.some((folder) => folder.role === role && folder.myRights?.mayReadItems),
    );
  };

/**
 * Brings one mail back; the notice to send, or null when there was nothing to bring back. The
 * notice leads to the mail under the id it has now.
 */
const bringBack = async (
  { call, sees }: Access,
  snooze: DueSnooze,
  own: boolean,
): Promise<Notice | null> => {
  if (snooze.noReply) {
    const mail = await remind(call, snooze, sees);
    return mail && noReplyNotice({ ...snooze, emailId: mail.id }, own ? mail : null);
  }
  const mail = await wake(call, snooze, sees);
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
  const signInOf = async (sessionId: string): Promise<SignIn | null> => {
    const token = await grants.accessToken(sessionId);
    if (!token) return null;
    const authorization = `Bearer ${token}`;
    const response = await fetch(`${env.STALWART_URL}/jmap/session`, {
      headers: { authorization },
    });
    if (!response.ok) return null;
    const { apiUrl, accounts } = (await response.json()) as JmapSession;
    return { authorization, apiUrl: onStalwart(env.STALWART_URL, apiUrl), accounts };
  };

  /** JMAP calls in this account with this sign-in, if it may write there, and what it sees. */
  const accessTo = (accountId: string, signIn: SignIn | null): Access | null => {
    const account = signIn?.accounts[accountId];
    if (!account || account.isReadOnly) return null;
    const { apiUrl, authorization } = signIn;
    const call: Call = async <T>(calls: unknown[]) => {
      const answer = await fetch(apiUrl, {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify({ using: USING, methodCalls: calls }),
      });
      if (!answer.ok) throw new Error(`JMAP ${answer.status}`);
      const { methodResponses } = (await answer.json()) as { methodResponses: [string, T][] };
      return methodResponses.map(([name, result]) => (name === "error" ? undefined : result));
    };
    return { call, sees: createSees(account, accountId, apiUrl, authorization) };
  };

  const wakeOne = async (snooze: DueSnooze, signInFor: typeof signInOf) => {
    const failures: Error[] = [];
    for (const { sessionId, userId } of await store.sessionsFor(snooze.userId)) {
      const access = accessTo(snooze.accountId, await signInFor(sessionId).catch(() => null));
      if (!access) continue;
      // Brought back by a colleague: the one who put it away may have lost the mailbox since, so
      // the notice names neither sender nor subject.
      const done = await bringBack(access, snooze, userId === snooze.userId).then(
        (notice) => ({ notice }),
        (error: Error) => void failures.push(error),
      );
      if (!done) continue;
      await store.remove(snooze.accountId, [snooze.emailId]);
      if (done.notice) await notify([snooze.by], done.notice);
      return;
    }
    // Nobody signed in who may write there and can tell: it stays due and is tried again next time.
    // Dass nur die passende Anmeldung fehlt, ist kein Fehler und stünde sonst jede Minute im Log.
    const failure = failures.find(({ message }) => message !== UNDECIDED);
    if (failure) throw failure;
  };

  // let: Sperre über die Takte hinweg, ein Durchgang, der noch läuft, lässt den nächsten aus
  let running = false;
  return {
    /** Everything due; a tick still at work skips the next. */
    tick: async () => {
      if (running) return;
      running = true;
      try {
        // Was liegen bleibt, ist jedes Mal zuerst dran: Viele davon hielten sonst alle anderen auf.
        const signInFor = once(signInOf);
        for (const snooze of await store.due(now())) {
          await wakeOne(snooze, signInFor).catch((error: Error) =>
            console.warn(`Wiedervorlage ${snooze.emailId}: ${error.message}`),
          );
        }
      } finally {
        running = false;
      }
    },
  };
};
