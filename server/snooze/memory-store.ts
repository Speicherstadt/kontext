/**
 * The snooze store in memory, enough for the routes and the waker: for their tests, and for the
 * demo, which runs the routes in the browser (src/demo). `list` and `due` sort by time like the
 * SQLite store (store.ts).
 */
import type { Snooze } from "./snooze";
import type { SnoozeStore } from "./store";

type Row = Snooze & { userId: string };

/** What `list` gives: the Wiedervorlage without who owns it, like the SQLite store. */
const withoutUser = ({ userId: _, ...snooze }: Row): Snooze => snooze;

const byUntil = (a: Snooze, b: Snooze) => Date.parse(a.until) - Date.parse(b.until);

export const memorySnoozeStore = () => {
  const rows: Row[] = [];
  const store: SnoozeStore = {
    list: async (accountId) =>
      rows
        .filter((row) => row.accountId === accountId)
        .sort(byUntil)
        .map(withoutUser),
    put: async (snoozes, userId) => {
      for (const snooze of snoozes) {
        const at = rows.findIndex(
          (row) => row.accountId === snooze.accountId && row.emailId === snooze.emailId,
        );
        if (at >= 0) rows.splice(at, 1);
        rows.push({ ...snooze, userId });
      }
    },
    remove: async (accountId, ids) => {
      for (const id of ids) {
        const at = rows.findIndex((row) => row.accountId === accountId && row.emailId === id);
        if (at >= 0) rows.splice(at, 1);
      }
    },
    due: async (now) => rows.filter((row) => Date.parse(row.until) <= now.getTime()).sort(byUntil),
    userOf: async (sessionId) => `user-${sessionId}`,
    sessionsFor: async () => [],
  };
  return { rows, store };
};
