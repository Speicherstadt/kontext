/** Agenten und App-Passwörter, die ohne belegte zweite Stufe entstanden sind: Ab dem Stichtag sind sie gesperrt. */
import { and, count, eq, isNull } from "drizzle-orm";
import type { Db } from "../db";
import { appPassword, mcpKey, stalwartGrant } from "../db/schema";

export type UnprovenAccess = { agents: number; appPasswords: number };

/** Die einer Person, ohne `userId` die der ganzen Firma. */
export const unprovenAccess = async (db: Db, userId?: string): Promise<UnprovenAccess> => {
  const countIn = async (table: typeof mcpKey | typeof appPassword) => {
    const [row] = await db
      .select({ n: count() })
      .from(table)
      .leftJoin(stalwartGrant, eq(stalwartGrant.sessionId, table.sessionId))
      .where(and(isNull(stalwartGrant.secondStep), userId ? eq(table.userId, userId) : undefined));
    return row?.n ?? 0;
  };
  return { agents: await countIn(mcpKey), appPasswords: await countIn(appPassword) };
};
