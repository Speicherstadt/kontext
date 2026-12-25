/**
 * Die Fristen der gemeinsamen Postfächer (src/lib/open-deadline.ts) und bis wohin schon erinnert
 * ist, in den Einstellungen der Firma.
 *
 * Ein Zeitpunkt je Postfach statt einer Liste gemeldeter Mails: Was überfällig ist, kam vor einer
 * Grenze, die nur vorwärts geht. Gemeldet wird, was zwischen der letzten und der neuen liegt, also
 * jede Mail einmal, auch nach einem Neustart und unter einer neuen Id. Er bleibt, wenn die Frist
 * länger oder ausgeschaltet wird.
 */
import { eq } from "drizzle-orm";
import { type OpenDeadline, type OpenDeadlines, withDeadline } from "../../src/lib/open-deadline";
import type { Db } from "../db";
import * as schema from "../db/schema";

const DEADLINES = "openDeadlines";
const TOLD_UNTIL = "openDeadlinesTold";

export type OverdueStore = {
  /** Nur die Postfächer mit Frist. */
  openDeadlines: () => Promise<OpenDeadlines>;
  saveOpenDeadline: (accountId: string, days: OpenDeadline) => Promise<void>;
  /** Je Postfach der Zeitpunkt (ISO), vor dem jede offene Mail schon gemeldet ist. */
  toldUntil: () => Promise<Record<string, string>>;
  saveToldUntil: (accountId: string, until: string) => Promise<void>;
};

export const createOverdueStore = (db: Db): OverdueStore => {
  const { companySetting } = schema;
  const read = async <T extends object>(key: string): Promise<T> => {
    const [row] = await db.select().from(companySetting).where(eq(companySetting.key, key));
    return (row ? JSON.parse(row.value) : {}) as T;
  };
  const write = async (key: string, value: object) => {
    const row = { key, value: JSON.stringify(value), updatedAt: new Date() };
    await db
      .insert(companySetting)
      .values(row)
      .onConflictDoUpdate({ target: companySetting.key, set: row });
  };
  const openDeadlines = () => read<OpenDeadlines>(DEADLINES);
  const toldUntil = () => read<Record<string, string>>(TOLD_UNTIL);
  return {
    openDeadlines,
    saveOpenDeadline: async (accountId, days) =>
      write(DEADLINES, withDeadline(await openDeadlines(), accountId, days)),
    toldUntil,
    saveToldUntil: async (accountId, until) =>
      write(TOLD_UNTIL, { ...(await toldUntil()), [accountId]: until }),
  };
};
