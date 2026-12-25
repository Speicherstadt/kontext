/** Wiedervorlagen in Kontext's SQLite, and the sign-ins that can bring them back. */
import { and, asc, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { groupBy } from "../../src/lib/group-by";
import { lastingId } from "../../src/lib/mail-id";
import type { Db } from "../db";
import * as schema from "../db/schema";
import type { SecondStepGate } from "../second-step-duty/gate";
import type { Snooze } from "./snooze";

/** `createdAt`: when a time was first stored for this mail; a new time keeps it. */
export type DueSnooze = Snooze & { userId: string; createdAt: Date };

export type SnoozeStore = {
  list: (accountId: string) => Promise<Snooze[]>;
  /**
   * `put` and `remove` also take out the entry under the id a mail had before its conversation was
   * merged with another (src/lib/mail-id.ts), else it would come back a second time.
   */
  put: (snoozes: Snooze[], userId: string) => Promise<void>;
  remove: (accountId: string, emailIds: string[]) => Promise<void>;
  /** What is due now, the oldest first. */
  due: (now: Date) => Promise<DueSnooze[]>;
  /** Whose sign-in session asks. */
  userOf: (sessionId: string) => Promise<string | null>;
  /**
   * Sessions to act with, unexpired: the newest of this person first, then the newest of everyone
   * else – in a shared mailbox a colleague can bring it back when the one who put it away is
   * signed out.
   */
  sessionsFor: (userId: string) => Promise<{ sessionId: string; userId: string }[]>;
};

type Row = typeof schema.snoozes.$inferSelect;
const toSnooze = ({ accountId, emailId, until, by, noReply }: Row): Snooze => ({
  accountId,
  emailId,
  until: until.toISOString(),
  by,
  noReply,
});

/** Takes out the entries of these mails of an account, and returns them. */
const takeOut = (
  db: Pick<Db, "select" | "delete">,
  accountId: string,
  emailIds: string[],
): Row[] => {
  const { snoozes } = schema;
  const wanted = new Set(emailIds.map(lastingId));
  const inAccount = eq(snoozes.accountId, accountId);
  const rows = db
    .select()
    .from(snoozes)
    .where(inAccount)
    .all()
    .filter(({ emailId }) => wanted.has(lastingId(emailId)));
  const ids = rows.map(({ emailId }) => emailId);
  if (ids.length)
    db.delete(snoozes)
      .where(and(inAccount, inArray(snoozes.emailId, ids)))
      .run();
  return rows;
};

/** `open`: ohne die Sitzungen, die ab dem Stichtag gesperrt sind (server/second-step-duty). */
export const createSnoozeStore = (
  db: Db,
  open: SecondStepGate["open"] = async (rows) => rows,
): SnoozeStore => ({
  list: async (accountId) =>
    (
      await db
        .select()
        .from(schema.snoozes)
        .where(eq(schema.snoozes.accountId, accountId))
        .orderBy(asc(schema.snoozes.until))
    ).map(toSnooze),
  // bun:sqlite führt eine Transaktion synchron aus, darum .run().
  put: async (snoozes, userId) =>
    db.transaction((tx) => {
      for (const [accountId, mails] of groupBy(snoozes, (snooze) => snooze.accountId)) {
        const before = takeOut(
          tx,
          accountId,
          mails.map(({ emailId }) => emailId),
        );
        const storedAt = new Map(before.map((row) => [lastingId(row.emailId), row.createdAt]));
        // Dieselbe Mail unter beiden Kennungen: Die letzte Zeit gilt.
        const latest = new Map(mails.map((snooze) => [lastingId(snooze.emailId), snooze]));
        const rows = [...latest].map(([id, snooze]) => ({
          ...snooze,
          until: new Date(snooze.until),
          userId,
          // Put away from the inbox after it came back: a Wiedervorlage again, no longer a reminder.
          noReply: snooze.noReply ?? false,
          createdAt: storedAt.get(id) ?? new Date(),
        }));
        tx.insert(schema.snoozes).values(rows).run();
      }
    }),
  remove: async (accountId, emailIds) => void takeOut(db, accountId, emailIds),
  due: async (now) =>
    (
      await db
        .select()
        .from(schema.snoozes)
        .where(lte(schema.snoozes.until, now))
        .orderBy(asc(schema.snoozes.until))
    ).map((row) => ({ ...toSnooze(row), userId: row.userId, createdAt: row.createdAt })),
  userOf: async (sessionId) => {
    const [row] = await db
      .select({ userId: schema.session.userId })
      .from(schema.session)
      .where(eq(schema.session.id, sessionId));
    return row?.userId ?? null;
  },
  sessionsFor: async (userId) => {
    const rows = await db
      .select({ sessionId: schema.session.id, userId: schema.session.userId })
      .from(schema.session)
      .innerJoin(schema.stalwartGrant, eq(schema.stalwartGrant.sessionId, schema.session.id))
      // A session past its end is signed out, even before Better Auth has cleaned it away.
      .where(gt(schema.session.expiresAt, new Date()))
      .orderBy(desc(schema.session.updatedAt));
    const seen = new Set<string>();
    const newest = (await open(rows)).filter(
      (row) => !seen.has(row.userId) && seen.add(row.userId),
    );
    return [
      ...newest.filter((row) => row.userId === userId),
      ...newest.filter((row) => row.userId !== userId),
    ];
  },
});
