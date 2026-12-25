/**
 * /api/company/second-step: die Pflicht zur zweiten Stufe für die Firmenverwaltung, hinter deren Prüfung
 * (company/routes.ts). Einschalten darf nur, wer selbst mit einer angemeldet ist, sonst sperrte sich die
 * Person zum Stichtag aus; und nur, wenn Stalwart die Passwörter selbst prüft, denn mit einem fremden
 * Verzeichnis (LDAP, SQL) lässt sich keine zweite Stufe einrichten.
 */
import { Hono } from "hono";
import { z } from "zod";
import { applied, bad, bodyOf, type Env } from "../company/context";
import type { Db } from "../db";
import type { SecondStep } from "../second-step";
import { unprovenAccess } from "./access";
import { readDuty, saveDuty } from "./policy";

export type SecondStepCompanyDeps = {
  db: Db;
  /** Womit die Sitzung dieser Anfrage angemeldet wurde. */
  secondStepNow: (request: Request) => Promise<SecondStep | null>;
  externalDirectory: () => Promise<boolean>;
  /** Vergleicht die Vermerke gleich mit den Konten (recheck.ts). */
  recheck: () => Promise<void>;
};

const bodySchema = z.object({ from: z.iso.datetime().nullable() });

const conflict = (error: string) => Response.json({ error }, { status: 409 });

export const secondStepCompanyRoutes = (deps: SecondStepCompanyDeps) => {
  const { db, secondStepNow, externalDirectory, recheck } = deps;
  const app = new Hono<Env>();

  app.get("/", async (c) => {
    const [duty, own, external, access] = await Promise.all([
      readDuty(db),
      secondStepNow(c.req.raw),
      externalDirectory(),
      unprovenAccess(db),
    ]);
    return c.json({
      from: duty?.from ?? null,
      proven: own !== null,
      external,
      agents: access.agents.length,
      appPasswords: access.appPasswords.length,
    });
  });

  app.put("/", async (c) => {
    const body = await bodyOf(c, bodySchema);
    if (!body) return bad("Angaben unvollständig.");
    if (body.from === null) {
      await saveDuty(db, null);
      return c.json({ from: null });
    }
    if (Date.parse(body.from) <= Date.now()) return bad("Der Stichtag muss in der Zukunft liegen.");
    if (!(await secondStepNow(c.req.raw)))
      return conflict(
        "Bitte melden Sie sich zuerst selbst mit Code, Passkey oder Firmenkonto an. Sonst wären Sie zum Stichtag gesperrt.",
      );
    if (await externalDirectory())
      return conflict(
        "Ein fremdes Verzeichnis (LDAP oder SQL) prüft die Passwörter Ihrer Firma. Damit lässt sich in Kontext keine zweite Stufe einrichten.",
      );
    await saveDuty(db, { from: body.from });
    applied(c);
    void recheck();
    return c.json({ from: body.from });
  });

  return app;
};
