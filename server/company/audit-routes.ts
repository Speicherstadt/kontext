/**
 * /api/company/audit: das Protokoll lesen und seine Aufbewahrung einstellen; hinter der Prüfung der
 * Firmenverwaltung (routes.ts). Einträge schreibt nur audit.ts; keine Route ändert oder löscht einen.
 */
import { Hono } from "hono";
import { z } from "zod";
import { AUDIT_AREAS, AUDIT_DAYS, AUDIT_PAGE_MAX, type AuditParty } from "./audit-actions";
import type { AuditLog } from "./audit-log";
import { applied, bad, bodyOf, type Env } from "./context";

const querySchema = z.object({
  person: z.string().min(1).max(64).optional(),
  area: z.enum(AUDIT_AREAS).optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(AUDIT_PAGE_MAX).default(50),
});

const retentionSchema = z.object({
  days: z
    .number()
    .int()
    .refine((days) => (AUDIT_DAYS as readonly number[]).includes(days)),
});

export type AuditSetup = { days: number; parties: AuditParty[] };

export const auditRoutes = (log: AuditLog) => {
  const app = new Hono<Env>();

  app.get("/", async (c) => {
    const query = querySchema.safeParse(c.req.query());
    return query.success ? c.json(await log.list(query.data)) : bad("Unbekannter Filter.");
  });

  /** Was die Ansicht neben der Liste braucht: die Aufbewahrung und die Personen für den Filter. */
  app.get("/setup", async (c) =>
    c.json({ days: await log.days(), parties: await log.parties() } satisfies AuditSetup),
  );

  app.put("/retention", async (c) => {
    const body = await bodyOf(c, retentionSchema);
    if (!body) return bad("Diese Aufbewahrung gibt es nicht zur Wahl.");
    await log.setDays(body.days);
    applied(c);
    return c.json({ days: body.days, removed: await log.prune() });
  });

  return app;
};
