/**
 * Tasks from mail rules: a rule with "Aufgabe anlegen" marks the mail in Stalwart (Sieve,
 * TASK_KEYWORD), also with Kontext closed. Every minute the server looks for marked mails in every
 * mailbox someone signed in can write to, makes the task – on that mailbox's board, linked to the
 * mail, in one's own mailbox for its owner – and takes the mark away.
 */
import type { Grants } from "../auth";
import type { Env } from "../env";
import type { NewTaskData, TaskLink } from "../model/tasks";
import { TASK_KEYWORD } from "../rules/script";
import type { TaskStore } from "./store";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"];
/** At most this many marked mails of one mailbox per minute. */
const BATCH = 50;

export type MarkedMail = {
  id: string;
  threadId: string | null;
  subject: string | null;
  from: { name: string | null; email: string }[] | null;
  receivedAt: string;
};

type JmapSession = {
  apiUrl: string;
  primaryAccounts: Record<string, string>;
  accounts: Record<string, { isReadOnly?: boolean; accountCapabilities: Record<string, unknown> }>;
};

type JmapCall = <T>(calls: unknown[]) => Promise<(T | undefined)[]>;

const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0);

/** "AW: Re: Angebot" → "Angebot". */
const plainSubject = (subject: string) =>
  subject.replace(/^(\s*(re|aw|wg|fwd?|antw)\s*:\s*)+/i, "").trim();

const when = (iso: string) =>
  new Date(iso).toLocaleString("de-DE", {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The task for a marked mail: its subject, linked to it; one's own mail is one's own task. */
export const taskOfMail = (mail: MarkedMail, accountId: string, personal: boolean): NewTaskData => {
  const sender = mail.from?.[0];
  const link: TaskLink = {
    kind: "mail",
    accountId,
    ref: mail.id,
    threadId: mail.threadId,
    label: mail.subject || "(ohne Betreff)",
    detail: [sender?.name || sender?.email, when(mail.receivedAt)].filter(Boolean).join(" · "),
  };
  return {
    accountId,
    projectId: null,
    title: plainSubject(mail.subject ?? "").slice(0, 300) || "Mail ohne Betreff",
    notes: "",
    status: "open",
    assigneeId: personal ? accountId : null,
    dueDate: null,
    dueTime: null,
    checklist: [],
    links: [link],
    remindAt: null,
    repeat: null,
    priority: null,
  };
};

/** JMAP-Aufrufe mit dem Token einer Sitzung, an Stalwart unter seiner Adresse im Server. */
const callerFor =
  (stalwartUrl: string, session: JmapSession, auth: { authorization: string }): JmapCall =>
  async <T>(calls: unknown[]) => {
    const api = new URL(session.apiUrl);
    const answer = await fetch(`${stalwartUrl}${api.pathname}${api.search}`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ using: USING, methodCalls: calls }),
    });
    if (!answer.ok) throw new Error(`JMAP ${answer.status}`);
    const { methodResponses } = (await answer.json()) as { methodResponses: [string, T][] };
    return methodResponses.map(([name, result]) => (name === "error" ? undefined : result));
  };

export const createRuleTasks = ({
  env,
  grants,
  sessions,
  store,
  changed = () => undefined,
}: {
  env: Env;
  grants: Pick<Grants, "accessToken">;
  /** The newest sign-in session of every person who has one. */
  sessions: () => Promise<string[]>;
  store: Pick<TaskStore, "create">;
  /** Told of a board that got tasks, for the live connection. */
  changed?: (accountId: string) => void;
}) => {
  /** Nimmt einer Mail die Markierung und legt ihre Aufgabe an; ob es eine wurde. */
  const takeMail = async (
    call: JmapCall,
    mail: MarkedMail,
    accountId: string,
    personal: boolean,
  ): Promise<boolean> => {
    // Erst die Markierung weg: Scheitert das, entsteht die Aufgabe in der nächsten Minute nicht
    // doppelt.
    const [set] = await call<{ updated?: Record<string, unknown> | null }>([
      [
        "Email/set",
        { accountId, update: { [mail.id]: { [`keywords/${TASK_KEYWORD}`]: null } } },
        "s",
      ],
    ]);
    if (!set?.updated || !(mail.id in set.updated)) return false;
    await store.create(taskOfMail(mail, accountId, personal), accountId);
    return true;
  };

  /** Marked mails of one mailbox become tasks; how many. */
  const sweep = async (call: JmapCall, accountId: string, personal: boolean) => {
    const [, got] = await call<{ list?: MarkedMail[] }>([
      [
        "Email/query",
        {
          accountId,
          filter: { hasKeyword: TASK_KEYWORD },
          sort: [{ property: "receivedAt", isAscending: true }],
          limit: BATCH,
        },
        "q",
      ],
      [
        "Email/get",
        {
          accountId,
          "#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
          properties: ["threadId", "subject", "from", "receivedAt"],
        },
        "g",
      ],
    ]);
    // Eine nach der anderen, höchstens BATCH: jede wartet auf die davor.
    return (got?.list ?? []).reduce(
      async (made, mail) =>
        (await made) + ((await takeMail(call, mail, accountId, personal)) ? 1 : 0),
      Promise.resolve(0),
    );
  };

  /**
   * Die Postfächer einer Sitzung, die in diesem Durchgang noch niemand ansah (`done`); wie viele
   * Aufgaben entstanden, auch wenn ein Postfach unterwegs scheitert.
   */
  const sweepSession = async (sessionId: string, done: Set<string>): Promise<number> => {
    // Lokale Liste je Postfach: was vor einem Fehler entstand, zählt mit.
    const counts: number[] = [];
    try {
      const token = await grants.accessToken(sessionId);
      if (!token) return 0;
      const auth = { authorization: `Bearer ${token}` };
      const response = await fetch(`${env.STALWART_URL}/jmap/session`, { headers: auth });
      if (!response.ok) return 0;
      const session = (await response.json()) as JmapSession;
      const call = callerFor(env.STALWART_URL, session, auth);
      const own = session.primaryAccounts[USING[1]!];
      for (const [accountId, account] of Object.entries(session.accounts)) {
        if (done.has(accountId) || account.isReadOnly) continue;
        if (!(USING[1]! in account.accountCapabilities)) continue;
        done.add(accountId);
        const count = await sweep(call, accountId, accountId === own);
        if (count) changed(accountId);
        counts.push(count);
      }
    } catch (error) {
      console.warn(`Aufgaben aus Regeln: ${(error as Error).message}`);
    }
    return sum(counts);
  };

  // let: Sperre über die Takte hinweg, ein Durchgang, der noch läuft, lässt den nächsten aus
  let running = false;
  return {
    tick: async (): Promise<number> => {
      if (running) return 0;
      running = true;
      try {
        // A shared mailbox is looked at once, by the first who may write in it.
        const done = new Set<string>();
        // Lokale Liste je Sitzung, nacheinander abgearbeitet.
        const counts: number[] = [];
        for (const sessionId of await sessions()) counts.push(await sweepSession(sessionId, done));
        return sum(counts);
      } finally {
        running = false;
      }
    },
  };
};
