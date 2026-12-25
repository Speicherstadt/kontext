/**
 * Logos der Absender: ob Kontext sie von den Websites der bekannten Domains holt und zeigt
 * (server/logos/). Lesen und ändern kann es nur die Firmenverwaltung.
 */
import { Hono } from "hono";
import { z } from "zod";
import { bad, bodyOf, type CompanyDeps, type Env } from "./context";

const logosSchema = z.object({ enabled: z.boolean() });

/** The Firmenverwaltung's switch; behind its check (routes.ts). */
export const senderLogoRoutes = ({ senderLogos }: CompanyDeps) => {
  const app = new Hono<Env>();
  app.get("/", async (c) => c.json({ enabled: (await senderLogos?.enabled()) ?? false }));
  app.put("/", async (c) => {
    const body = await bodyOf(c, logosSchema);
    if (!body || !senderLogos) return bad("Angaben unvollständig.");
    await senderLogos.setEnabled(body.enabled);
    return c.json({ enabled: body.enabled });
  });
  return app;
};
