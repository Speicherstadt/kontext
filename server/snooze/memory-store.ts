/**
 * The snooze store in memory, enough for the routes and the waker: for their tests, and for the
 * demo, which runs the routes in the browser (src/demo). `list` and `due` sort by time like the
 * SQLite store (store.ts).
 */
import { mailKey } from "../../src/lib/mail-id";
import type { Snooze } from "./snooze";
import type { DueSnooze, SnoozeStore } from "./store";

/** What `list` gives: the Wiedervorlage without who owns it, like the SQLite store. */
const withoutUser = ({ userId: _, createdAt: __, ...snooze }: DueSnooze): Snooze => snooze;

const byUntil = (a: Snooze, b: Snooze) => Date.parse(a.until) - Date.parse(b.until);

export const memorySnoozeStore = () => {
  const rows: DueSnooze[] = [];
  /** Takes the entry of this mail out, also one under the id it had before (mail-id.ts). */
  const take = (accountId: string, emailId: string) => {
    const key = mailKey(accountId, emailId);
    const at = rows.findIndex((row) => mailKey(row.accountId, row.emailId) === key);
    return at >= 0 ? rows.splice(at, 1)[0] : undefined;
  };
  const store: SnoozeStore = {
    list: async (accountId) =>
      rows
        .filter((row) => row.accountId === accountId)
        .sort(byUntil)
        .map(withoutUser),
    put: async (snoozes, userId) => {
      for (const snooze of snoozes) {
        const createdAt = take(snooze.accountId, snooze.emailId)?.createdAt ?? new Date();
        rows.push({ ...snooze, userId, createdAt });
      }
    },
    remove: async (accountId, ids) => {
      for (const id of ids) take(accountId, id);
    },
    due: async (now) => rows.filter((row) => Date.parse(row.until) <= now.getTime()).sort(byUntil),
    userOf: async (sessionId) => `user-${sessionId}`,
    sessionsFor: async () => [],
  };
  return { rows, store };
};
