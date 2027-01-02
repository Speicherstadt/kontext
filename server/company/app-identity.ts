/**
 * App-Name und Symbol (server/app-identity/): Ändern kann beides nur die Firmenverwaltung. Lesen kann es jeder
 * unter /api/app, auch ohne Anmeldung (app.ts): Die Anmeldeseite und der Browser beim Installieren brauchen es.
 */
import { Hono } from "hono";
import { appIdentitySchema } from "../app-identity/schema";
import { bad, bodyOf, type CompanyDeps, type Env } from "./context";

/** The Firmenverwaltung's change; behind its check (routes.ts). */
export const appIdentityRoutes = ({ appIdentity }: CompanyDeps) => {
  const app = new Hono<Env>();
  app.put("/", async (c) => {
    const body = await bodyOf(c, appIdentitySchema);
    if (!body || !appIdentity) return bad("Angaben unvollständig.");
    await appIdentity.save(body);
    return c.json(body);
  });
  return app;
};
