/** Was als Name und Farbe einer Instanz gilt, für die Variablen (env.ts) und die Firmenverwaltung. */
import { z } from "zod";
import { APP_COLORS, APP_NAME_MAX } from "../../src/lib/app-identity";

/** Der Name steht in Manifest, Seite und Titel, immer auf einer Zeile. */
export const appNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(APP_NAME_MAX)
  .regex(/^\P{Cc}*$/u);

export const appIdentitySchema = z.object({ name: appNameSchema, color: z.enum(APP_COLORS) });
