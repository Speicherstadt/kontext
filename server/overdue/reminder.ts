/**
 * Erinnert an Mails, die im gemeinsamen Postfach zu lange offen sind (src/lib/open-deadline.ts):
 * die zuständige Person, ohne Zuweisung die Mitglieder, je Mail einmal (store.ts).
 *
 * Wie bei der Wiedervorlage (server/snooze/waker.ts) liest eine Anmeldung, die das Postfach als
 * Mitglied sieht; der Schlüssel des Servers kommt nicht vor. Ein Mitglied ist, wem Stalwart das
 * jetzt mit der eigenen Anmeldung sagt: Wer das Postfach verloren hat oder abgemeldet ist, erfährt
 * nichts.
 */
import { assignmentOf } from "../../src/lib/assignment";
import { deadlineOf, overdueBefore } from "../../src/lib/open-deadline";
import { isMember } from "../account-rights";
import type { SignedIn } from "../external/user-jmap";
import type { Notice } from "../push/pusher";
import type { PushStore } from "../push/store";
import type { SnoozeStore } from "../snooze/store";
import { type Found, findOverdue } from "./find";
import type { OverdueStore } from "./store";

const MAIL = "urn:ietf:params:jmap:mail";

type SignIn = Pick<SignedIn, "call" | "session">;
type SignInOf = (sessionId: string) => Promise<SignIn | null>;

const daysText = (days: number) =>
  days === 1 ? "mehr als einem Arbeitstag" : `mehr als ${days} Arbeitstagen`;

const link = (accountId: string, query: string) =>
  `/mail/${encodeURIComponent(accountId)}/inbox?${query}`;

/** Eine Mail mit Absender und Betreff, mehrere als eine Meldung mit ihrer Zahl. */
const noticeOf = (
  mails: Found[],
  { accountId, name, days, more }: { accountId: string; name: string; days: number; more: boolean },
): Notice => {
  const [first] = mails;
  if (mails.length === 1 && first) {
    const from = first.from?.[0];
    return {
      title: `Noch offen: ${from?.name || from?.email || "Mail"}`,
      body: `${first.subject || "(kein Betreff)"} – seit ${daysText(days)} in ${name}`,
      url: link(accountId, `email=${encodeURIComponent(first.id)}`),
      tag: `overdue-${first.id}`,
    };
  }
  return {
    title: `${more ? "Mindestens " : ""}${mails.length} Mails noch offen`,
    body: `Seit ${daysText(days)} in ${name}`,
    url: link(accountId, "assigned=open"),
    tag: `overdue-${accountId}-${first?.id}`,
  };
};

/** Die Anmeldungen eines Durchgangs, jede höchstens einmal geholt und erst, wenn sie gebraucht wird. */
const membersFrom = (sessionIds: string[], signIn: SignInOf) => {
  const asked = new Map<string, Promise<SignIn | null>>();
  const signInFor = (sessionId: string) => {
    const known = asked.get(sessionId) ?? signIn(sessionId).catch(() => null);
    asked.set(sessionId, known);
    return known;
  };
  const memberOf = async (accountId: string, sessionId: string) => {
    const found = await signInFor(sessionId);
    const account = found?.session.accounts[accountId];
    return found && account && !account.isPersonal && isMember(account)
      ? { ...found, sessionId, name: account.name ?? "", id: found.session.primaryAccounts[MAIL] }
      : null;
  };
  return {
    /** Das erste Mitglied, das sich findet; `likely` zuerst. */
    first: async (accountId: string, likely: string | undefined) => {
      const order = [...new Set([...sessionIds.filter((id) => id === likely), ...sessionIds])];
      for (const sessionId of order) {
        const member = await memberOf(accountId, sessionId);
        if (member) return member;
      }
      return null;
    },
    ids: async (accountId: string) => {
      const members = await Promise.all(sessionIds.map((id) => memberOf(accountId, id)));
      return members.flatMap((member) => member?.id ?? []);
    },
  };
};

export const createOverdueReminder = ({
  store,
  sessionsFor,
  signIn,
  mailboxesOff,
  notify,
  now = () => new Date(),
}: {
  store: Pick<OverdueStore, "openDeadlines" | "toldUntil" | "saveToldUntil">;
  sessionsFor: SnoozeStore["sessionsFor"];
  signIn: SignInOf;
  mailboxesOff: PushStore["mailboxesOff"];
  notify: (memberIds: string[], notice: Notice) => Promise<void>;
  now?: () => Date;
}) => {
  /** Mit welcher Anmeldung es beim letzten Mal ging: Dann fragt ein Durchgang nur diese. */
  const reader = new Map<string, string>();

  const remind = async (
    accountId: string,
    days: number,
    after: string | null,
    members: ReturnType<typeof membersFrom>,
  ) => {
    const before = overdueBefore(now(), days);
    if (after && Date.parse(after) >= before.getTime()) return;
    const member = await members.first(accountId, reader.get(accountId));
    if (!member) return;
    reader.set(accountId, member.sessionId);
    const { mails, more } = await findOverdue(member.call, accountId, after, before);
    const people = mails.length ? await members.ids(accountId) : [];
    const notices = new Map<string, { to: string[]; notice: Notice }>();
    for (const person of people) {
      const theirs = mails.filter((mail) => [null, person].includes(assignmentOf(mail).assignee));
      if (!theirs.length || (await mailboxesOff(person)).includes(accountId)) continue;
      const notice = noticeOf(theirs, { accountId, name: member.name, days, more });
      const key = JSON.stringify(notice);
      notices.set(key, { to: [...(notices.get(key)?.to ?? []), person], notice });
    }
    // Erst merken, dann melden: Bricht es dazwischen ab, fehlt eine Meldung, doppelt kommt keine.
    await store.saveToldUntil(accountId, before.toISOString());
    for (const { to, notice } of notices.values()) await notify(to, notice);
  };

  // let: Sperre über die Takte hinweg, ein Durchgang, der noch läuft, lässt den nächsten aus
  let running = false;
  return {
    tick: async () => {
      if (running) return;
      running = true;
      try {
        const deadlines = await store.openDeadlines();
        const accountIds = Object.keys(deadlines).filter((id) => deadlineOf(deadlines, id));
        if (!accountIds.length) return;
        const told = await store.toldUntil();
        const sessions = (await sessionsFor("")).map(({ sessionId }) => sessionId);
        const members = membersFrom(sessions, signIn);
        for (const accountId of accountIds) {
          const days = deadlineOf(deadlines, accountId);
          await remind(accountId, days, told[accountId] ?? null, members).catch((error: Error) =>
            console.warn(`Offene Mails in ${accountId}: ${error.message}`),
          );
        }
      } finally {
        running = false;
      }
    },
  };
};
