/** In welcher Reihenfolge jemand die anderen Postfächer sieht, in Kontexts SQLite. */
import { eq } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";

export type MailboxOrderStore = {
  /** Die Konten in der gewählten Reihenfolge; leer, solange nichts umsortiert ist. */
  get: (memberId: string) => Promise<string[]>;
  set: (memberId: string, accountIds: string[]) => Promise<void>;
};

export const createMailboxOrderStore = (db: Db): MailboxOrderStore => ({
  get: async (memberId) => {
    const [row] = await db
      .select()
      .from(schema.mailboxOrders)
      .where(eq(schema.mailboxOrders.memberId, memberId));
    return row?.accountIds ?? [];
  },
  set: async (memberId, accountIds) => {
    const updatedAt = new Date();
    await db
      .insert(schema.mailboxOrders)
      .values({ memberId, accountIds, updatedAt })
      .onConflictDoUpdate({
        target: schema.mailboxOrders.memberId,
        set: { accountIds, updatedAt },
      });
  },
});
