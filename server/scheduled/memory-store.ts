/**
 * Die geplanten Mails im Speicher, für die Tests der Routen und für die Demo, die die Routen im
 * Browser ausführt (src/demo). Geordnet wie in SQLite (store.ts).
 */
import type { ScheduledMail } from "./scheduled";
import type { ScheduledStore } from "./store";

type Row = ScheduledMail & { userId: string };

const byTime = (a: ScheduledMail, b: ScheduledMail) => Date.parse(a.sendAt) - Date.parse(b.sendAt);

export const memoryScheduledStore = (): ScheduledStore => {
  const rows = new Map<string, Row>();
  const keyOf = ({ accountId, emailId }: Pick<Row, "accountId" | "emailId">) =>
    `${accountId}/${emailId}`;
  return {
    list: async (accountId) =>
      [...rows.values()]
        .filter((row) => row.accountId === accountId)
        .sort(byTime)
        .map(({ userId: _, ...mail }) => mail),
    put: async (mail, userId) => void rows.set(keyOf(mail), { ...mail, userId }),
    remove: async (mail) => void rows.delete(keyOf(mail)),
    due: async (now) =>
      [...rows.values()].filter((row) => Date.parse(row.sendAt) <= now.getTime()).sort(byTime),
  };
};
