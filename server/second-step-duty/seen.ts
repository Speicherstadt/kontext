/** Was der vorige Durchgang je Konto gesehen hat, als ein company_setting (setup-watch.ts, app-password-watch.ts). */
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db";
import { companySetting } from "../db/schema";

/** Je Kennung des Kontos, was es hatte; ohne etwas fehlt es. */
const seenSchema = z.record(z.string(), z.array(z.string()));
export type Seen = z.infer<typeof seenSchema>;

export const createSeen = (db: Db, key: string) => ({
  read: async (): Promise<Seen | null> => {
    const [row] = await db
      .select({ value: companySetting.value })
      .from(companySetting)
      .where(eq(companySetting.key, key));
    return row ? seenSchema.parse(JSON.parse(row.value)) : null;
  },
  save: async (seen: Seen) => {
    const row = { key, value: JSON.stringify(seen), updatedAt: new Date() };
    await db
      .insert(companySetting)
      .values(row)
      .onConflictDoUpdate({ target: companySetting.key, set: row });
  },
  forget: async () => {
    await db.delete(companySetting).where(eq(companySetting.key, key));
  },
});
