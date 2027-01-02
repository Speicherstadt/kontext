/**
 * Name und Symbol dieser Instanz: ein company_setting, das die Firmenverwaltung setzt
 * (server/company/app-identity.ts), sonst die Vorgabe aus den Variablen (env.ts).
 */
import { eq } from "drizzle-orm";
import type { AppIdentity } from "../../src/lib/app-identity";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { appIdentitySchema } from "./schema";

const SETTING = "appIdentity";

export type AppIdentityStore = {
  read: () => Promise<AppIdentity>;
  save: (identity: AppIdentity) => Promise<void>;
};

export const createAppIdentityStore = (db: Db, preset: AppIdentity): AppIdentityStore => ({
  // Jede Seite der App fragt danach: Ist der Wert nicht zu lesen, kommt sie mit der Vorgabe.
  read: async () => {
    try {
      const [row] = await db
        .select()
        .from(schema.companySetting)
        .where(eq(schema.companySetting.key, SETTING));
      return row ? appIdentitySchema.parse(JSON.parse(row.value)) : preset;
    } catch (error) {
      console.warn(`App-Name und Symbol: ${(error as Error).message}`);
      return preset;
    }
  },
  save: async (identity) => {
    const row = { key: SETTING, value: JSON.stringify(identity), updatedAt: new Date() };
    await db
      .insert(schema.companySetting)
      .values(row)
      .onConflictDoUpdate({ target: schema.companySetting.key, set: row });
  },
});
