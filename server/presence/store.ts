/**
 * The status people chose, and who has a phone that gets notifications, from Kontext's SQLite. The
 * table is called `phone_status` because only telephony knew a status once.
 */
import { and, eq, gt } from "drizzle-orm";
import { deviceOf } from "../access/devices";
import type { Db } from "../db";
import * as schema from "../db/schema";
import type { PersonStatus } from "../model/presence";
import type { SecondStepGate } from "../second-step-gate/gate";

/** What `deviceOf` calls a phone or a tablet; an iPad calls itself a Mac and is not told apart. */
const MOBILE_SYSTEMS = ["iPhone", "iPad", "Android"];

/** `open`: without the sessions locked from the cut-off date on (server/second-step-gate). */
export const createPresenceStore = (
  db: Db,
  open: SecondStepGate["open"] = async (rows) => rows,
) => ({
  statuses: async (): Promise<PersonStatus[]> =>
    (await db.select().from(schema.phoneStatus)).map((row) => ({
      memberId: row.memberId,
      mode: row.mode as PersonStatus["mode"],
      until: row.until?.toISOString() ?? null,
    })),

  setStatus: async (status: PersonStatus, now = new Date()) => {
    if (status.mode === "available") {
      await db.delete(schema.phoneStatus).where(eq(schema.phoneStatus.memberId, status.memberId));
      return;
    }
    const row = {
      memberId: status.memberId,
      mode: status.mode,
      until: status.until ? new Date(status.until) : null,
      updatedAt: now,
    };
    await db
      .insert(schema.phoneStatus)
      .values(row)
      .onConflictDoUpdate({ target: schema.phoneStatus.memberId, set: row });
  },

  /** Whose phone gets notifications: a push subscription made in a session on a phone. */
  onMobile: async (now = new Date()): Promise<string[]> => {
    const rows = await db
      .select({
        memberId: schema.pushSubscriptions.memberId,
        sessionId: schema.pushSubscriptions.sessionId,
        userAgent: schema.session.userAgent,
      })
      .from(schema.pushSubscriptions)
      .innerJoin(
        schema.session,
        and(
          eq(schema.session.id, schema.pushSubscriptions.sessionId),
          gt(schema.session.expiresAt, now),
        ),
      );
    const phones = (await open(rows)).filter(({ userAgent }) =>
      MOBILE_SYSTEMS.includes(deviceOf(userAgent).system ?? ""),
    );
    return [...new Set(phones.map(({ memberId }) => memberId))];
  },
});

export type PresenceStore = ReturnType<typeof createPresenceStore>;
