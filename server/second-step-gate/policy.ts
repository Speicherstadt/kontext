/**
 * Die Pflicht zur zweiten Stufe (#422): ein company_setting mit dem Stichtag. Gelesen wird es bei jeder
 * Anfrage neu, damit der Notausgang auf dem Server (second-step-off.ts) sofort gilt.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db";
import { companySetting } from "../db/schema";

export const DUTY_KEY = "secondStepDuty";

const dutySchema = z.object({
  /** Ab diesem Zeitpunkt kommt ohne zweite Stufe niemand mehr hinein. */
  from: z.iso.datetime(),
  /** Seit dem Stichtag sind die alten Anmeldungen in Dokumente beendet (recheck.ts). */
  documentsEnded: z.boolean().optional(),
});

export type Duty = z.infer<typeof dutySchema>;

const parse = (value: string): Duty => {
  try {
    return dutySchema.parse(JSON.parse(value));
  } catch {
    throw new Error("Die Pflicht zur zweiten Stufe ist nicht lesbar");
  }
};

/** null: Es gibt keine Pflicht. Wirft, wenn der Stand nicht zu lesen ist; dann bleibt gesperrt. */
export const readDuty = async (db: Db): Promise<Duty | null> => {
  const [row] = await db
    .select({ value: companySetting.value })
    .from(companySetting)
    .where(eq(companySetting.key, DUTY_KEY));
  return row ? parse(row.value) : null;
};

export const saveDuty = async (db: Db, duty: Duty | null): Promise<void> => {
  if (!duty) {
    await db.delete(companySetting).where(eq(companySetting.key, DUTY_KEY));
    return;
  }
  const row = { key: DUTY_KEY, value: JSON.stringify(duty), updatedAt: new Date() };
  await db
    .insert(companySetting)
    .values(row)
    .onConflictDoUpdate({ target: companySetting.key, set: row });
};
