/**
 * Wer in einem gemeinsamen Postfach gerade welche Mail offen hat oder beantwortet. Nur im
 * Arbeitsspeicher: Es wird nichts gespeichert, ein Neustart vergisst alles. Jedes offene Fenster
 * (Tab) meldet sich, solange es dabei ist, alle `BEAT_MS`
 * (src/lib/mail-readers.ts) wieder; bleibt das aus (Schlafmodus,
 * abgestürzter Browser, Verbindung weg), gilt es nach `TTL_MS` als gegangen. Weitergesagt wird nur,
 * was sich für andere ändert, und nur an Leute, die das Postfach in diesem Moment öffnen dürfen
 * (`publishChecked`, hub.ts).
 */
import {
  type MailReader,
  type MailReaders,
  type Reading,
  TTL_MS,
} from "../../src/lib/mail-readers";
import type { Hub } from "./hub";

export { TTL_MS };

/** Mehr Fenster einer Person zählen nicht; das älteste fällt weg. */
const MAX_TABS = 20;

export type MailReadersEvent = { type: "mail-readers"; accountId: string } & MailReaders;

type Entry = Reading & { memberId: string; tab: string; until: number };

export type MailReadersStore = {
  /** Was ein Fenster gerade zeigt; null, wenn keine Mail mehr. */
  report(memberId: string, tab: string, reading: Reading | null): void;
  /** Der Stand der Postfächer. */
  of(accountIds: string[]): Record<string, MailReaders>;
  /** Vergisst, wer sich nicht mehr meldet, und sagt es weiter. */
  sweep(): void;
};

/** Je Person und Mail eine Zeile, auch bei mehreren Fenstern; „antwortet“ schlägt „liest“. */
const readersIn = (entries: Entry[], accountId: string): MailReader[] => {
  const people = new Map<string, MailReader>();
  for (const { emailId, threadId, memberId, state, ...entry } of entries) {
    const key = `${memberId}/${emailId}`;
    if (entry.accountId !== accountId || people.get(key)?.state === "reply") continue;
    people.set(key, { emailId, threadId, memberId, state });
  }
  return [...people.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, reader]) => reader);
};

export const createMailReaders = ({
  hub,
  now = Date.now,
}: {
  hub: Pick<Hub, "publishChecked">;
  now?: () => number;
}): MailReadersStore => {
  const entries = new Map<string, Entry>();
  const seqs = new Map<string, number>();
  const list = (accountId: string) => readersIn([...entries.values()], accountId);
  const alive = () => [...entries.values()].filter((entry) => entry.until > now());

  /** Führt die Änderung aus und sagt jedem Postfach Bescheid, in dem andere sie sehen. */
  const change = (accountIds: Iterable<string>, apply: () => void) => {
    const before = [...new Set(accountIds)].map((id) => [id, JSON.stringify(list(id))] as const);
    apply();
    for (const [accountId, known] of before) {
      const readers = list(accountId);
      if (JSON.stringify(readers) === known) continue;
      const seq = (seqs.get(accountId) ?? 0) + 1;
      seqs.set(accountId, seq);
      void hub.publishChecked({ type: "mail-readers", accountId, seq, readers }, (viewer) =>
        viewer.accountIds.includes(accountId),
      );
    }
  };

  return {
    report: (memberId, tab, reading) => {
      const key = `${memberId}/${tab}`;
      const touched = [entries.get(key)?.accountId, reading?.accountId];
      const mine = [...entries].filter(([, entry]) => entry.memberId === memberId);
      const oldest = mine.length >= MAX_TABS && !entries.has(key) ? mine[0] : undefined;
      change(
        [...touched, oldest?.[1].accountId].filter((id) => id !== undefined),
        () => {
          // Neu eingereiht: Die Map hält so das am längsten stille Fenster vorn.
          entries.delete(key);
          if (oldest) entries.delete(oldest[0]);
          if (reading) entries.set(key, { ...reading, memberId, tab, until: now() + TTL_MS });
        },
      );
    },
    of: (accountIds) => {
      const present = alive();
      return Object.fromEntries(
        accountIds.map((id) => [id, { seq: seqs.get(id) ?? 0, readers: readersIn(present, id) }]),
      );
    },
    sweep: () => {
      const gone = [...entries].filter(([, entry]) => entry.until <= now());
      if (!gone.length) return;
      change(
        gone.map(([, entry]) => entry.accountId),
        () => {
          for (const [key] of gone) entries.delete(key);
        },
      );
    },
  };
};
