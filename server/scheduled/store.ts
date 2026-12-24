/** Die Sendezeiten der geplanten Mails in der SQLite von Kontext. */
import { and, asc, eq, lte } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";
import type { ScheduledMail } from "./scheduled";

export type ScheduledStore = {
  /** Die geplanten Mails eines Kontos, die nächste zuerst. */
  list: (accountId: string) => Promise<ScheduledMail[]>;
  put: (mail: ScheduledMail, userId: string) => Promise<void>;
  remove: (mail: Pick<ScheduledMail, "accountId" | "emailId">) => Promise<void>;
  /** Deren Sendezeit vorbei ist, die älteste zuerst. */
  due: (now: Date) => Promise<(ScheduledMail & { userId: string })[]>;
};

const { scheduledMails } = schema;

const toMail = ({
  accountId,
  emailId,
  sendAt,
}: typeof scheduledMails.$inferSelect): ScheduledMail => ({
  accountId,
  emailId,
  sendAt: sendAt.toISOString(),
});

export const createScheduledStore = (db: Db): ScheduledStore => ({
  list: async (accountId) =>
    (
      await db
        .select()
        .from(scheduledMails)
        .where(eq(scheduledMails.accountId, accountId))
        .orderBy(asc(scheduledMails.sendAt))
    ).map(toMail),
  put: async (mail, userId) => {
    const sendAt = new Date(mail.sendAt);
    await db
      .insert(scheduledMails)
      .values({ ...mail, sendAt, userId, createdAt: new Date() })
      .onConflictDoUpdate({
        target: [scheduledMails.accountId, scheduledMails.emailId],
        set: { sendAt, userId },
      });
  },
  remove: async ({ accountId, emailId }) => {
    await db
      .delete(scheduledMails)
      .where(and(eq(scheduledMails.accountId, accountId), eq(scheduledMails.emailId, emailId)));
  },
  due: async (now) =>
    (
      await db
        .select()
        .from(scheduledMails)
        .where(lte(scheduledMails.sendAt, now))
        .orderBy(asc(scheduledMails.sendAt))
    ).map((row) => ({ ...toMail(row), userId: row.userId })),
});
