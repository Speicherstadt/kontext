/**
 * The status people chose, and who has a phone that gets notifications, from Kontext's SQLite. The
 * table is called `phone_status` because only telephony knew a status once.
 */
import { and, eq, gt, inArray, like, or } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";
import type { PersonStatus } from "../model/presence";
import type { SecondStepGate } from "../second-step-gate/gate";

/** How a phone or a tablet names itself; an iPad that calls itself a Mac is not told apart. */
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
    const onPhones = db
      .select({ id: schema.session.id })
      .from(schema.session)
      .where(
        and(
          gt(schema.session.expiresAt, now),
          or(...MOBILE_SYSTEMS.map((name) => like(schema.session.userAgent, `%${name}%`))),
        ),
      );
    const rows = await db
      .selectDistinct({
        memberId: schema.pushSubscriptions.memberId,
        sessionId: schema.pushSubscriptions.sessionId,
      })
      .from(schema.pushSubscriptions)
      .where(inArray(schema.pushSubscriptions.sessionId, onPhones));
    const phones = await open(rows);
    return [...new Set(phones.map(({ memberId }) => memberId))];
  },
});

export type PresenceStore = ReturnType<typeof createPresenceStore>;
