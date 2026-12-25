/** Agenten und App-Passwörter, die ohne belegte zweite Stufe entstanden sind: Ab dem Stichtag sind sie gesperrt. */
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db";
import { appPassword, mcpKey, stalwartGrant } from "../db/schema";

export type UnprovenAccess = { agents: string[]; appPasswords: string[] };

/** Die Kennungen einer Person, ohne `userId` die der ganzen Firma. */
export const unprovenAccess = async (db: Db, userId?: string): Promise<UnprovenAccess> => {
  const idsIn = async (table: typeof mcpKey | typeof appPassword) => {
    const rows = await db
      .select({ id: table.id })
      .from(table)
      .leftJoin(stalwartGrant, eq(stalwartGrant.sessionId, table.sessionId))
      .where(and(isNull(stalwartGrant.secondStep), userId ? eq(table.userId, userId) : undefined));
    return rows.map(({ id }) => id);
  };
  return { agents: await idsIn(mcpKey), appPasswords: await idsIn(appPassword) };
};
