/**
 * Bemerkt eine zweite Stufe, die nicht auf der Seite zum Einrichten entstand: in den Einstellungen, über
 * /jmap oder direkt bei Stalwart. Wer ein gestohlenes Passwort hat, richtete sonst vor dem Stichtag
 * unbemerkt eine eigene ein und behielte den Zugang darüber hinaus. Verglichen wird mit dem Stand vom
 * vorigen Durchgang (recheck.ts); der erste, seit es die Pflicht gibt, merkt ihn sich nur.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { type StalwartAccount, secondStepOf } from "../company/accounts";
import type { Db } from "../db";
import { companySetting } from "../db/schema";
import type { Method } from "./notice";

/** Was das Konto hat, wie es die Vermerke nennen. */
export const METHODS_SET: Record<ReturnType<typeof secondStepOf>, Method[]> = {
  none: [],
  code: ["code"],
  passkey: ["passkey"],
  both: ["code", "passkey"],
};

/** `locked`: Bis eben kam die Person nicht mehr hinein, die Meldung geht auch an die Firmenverwaltung. */
export type Report = (email: string, method: Method, locked: boolean) => Promise<void>;

export const SEEN_KEY = "secondStepSeen";
/** Je Kennung des Kontos, was es hatte; ohne zweite Stufe fehlt es. */
const seenSchema = z.record(z.string(), z.array(z.enum(["code", "passkey"])));
type Seen = z.infer<typeof seenSchema>;

const keyOf = (email: string, method: Method) => `${email.toLowerCase()} ${method}`;

export const createSetupWatch = (db: Db, report: Report) => {
  /** Was die Seite zum Einrichten seit dem vorigen Durchgang selbst gemeldet hat. */
  const known = new Set<string>();

  const read = async (): Promise<Seen | null> => {
    const [row] = await db
      .select({ value: companySetting.value })
      .from(companySetting)
      .where(eq(companySetting.key, SEEN_KEY));
    return row ? seenSchema.parse(JSON.parse(row.value)) : null;
  };
  const save = async (seen: Seen) => {
    const row = { key: SEEN_KEY, value: JSON.stringify(seen), updatedAt: new Date() };
    await db
      .insert(companySetting)
      .values(row)
      .onConflictDoUpdate({ target: companySetting.key, set: row });
  };

  return {
    reported: (email: string, method: Method) => void known.add(keyOf(email, method)),
    /** Ohne Pflicht wird nichts verglichen; die nächste beginnt neu. */
    forget: async () => {
      known.clear();
      await db.delete(companySetting).where(eq(companySetting.key, SEEN_KEY));
    },
    /** Vor der Frage nach den Konten aufzurufen: Was erst danach gemeldet wird, fehlt vielleicht darin. */
    start: () => {
      const done = new Set(known);
      return async (accounts: StalwartAccount[], inForce: boolean) => {
        for (const key of done) known.delete(key);
        const has = accounts.flatMap((account) => {
          const methods = METHODS_SET[secondStepOf(account)];
          return methods.length ? [{ id: account.id, email: account.emailAddress, methods }] : [];
        });
        const before = await read();
        // Zuerst merken: Scheitert eine Mail, soll nicht jeder Durchgang alle wiederholen.
        await save(Object.fromEntries(has.map(({ id, methods }) => [id, methods])));
        if (!before) return;
        for (const { id, email, methods } of has) {
          const had = before[id] ?? [];
          for (const method of methods) {
            if (!email || had.includes(method) || done.has(keyOf(email, method))) continue;
            await report(email, method, inForce && !had.length).catch((error: Error) =>
              console.error(`Zweite Stufe von ${email} nicht gemeldet: ${error.message}`),
            );
          }
        }
      };
    },
  };
};
