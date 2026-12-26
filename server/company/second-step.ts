/**
 * /api/company/second-step: die Pflicht zur zweiten Stufe für die Firmenverwaltung, hinter deren Prüfung
 * (company/routes.ts). Ändern darf sie nur, wer selbst mit einer angemeldet ist: Beim Einschalten sperrte
 * sich die Person sonst zum Stichtag aus. Einschalten geht außerdem nur, wenn Stalwart die Passwörter
 * selbst prüft: Mit einem fremden Verzeichnis (LDAP, SQL) lässt sich keine zweite Stufe einrichten, darum
 * geht das Ausschalten dort immer.
 */
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import type { Db } from "../db";
import type { SecondStep } from "../second-step";
import { unprovenAccess } from "../second-step-gate/access";
import { readDuty, saveDuty } from "../second-step-gate/policy";
import { applied, bad, bodyOf, type Env } from "./context";

export type SecondStepCompanyDeps = {
  db: Db;
  /** Womit die Sitzung dieser Anfrage angemeldet wurde. */
  secondStepNow: (request: Request) => Promise<SecondStep | null>;
  externalDirectory: () => Promise<boolean>;
  /** Vergleicht die Vermerke und den Ablauf der Passwörter gleich mit den Konten (recheck.ts). */
  recheck: () => Promise<void>;
};

const bodySchema = z.object({ from: z.iso.datetime().nullable() });

const conflict = (error: string) => Response.json({ error }, { status: 409 });

/** Nach einer Änderung an Personen gleich abgleichen: Bis zum Takt reichte sonst das neue Passwort. */
export const recheckAfterChange =
  ({ recheck }: Pick<SecondStepCompanyDeps, "recheck">): MiddlewareHandler<Env> =>
  async (c, next) => {
    await next();
    if (c.req.method !== "GET" && (c.res.ok || c.get("applied"))) void recheck();
  };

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
    const proven = (await secondStepNow(c.req.raw)) !== null;
    if (body.from === null) {
      // Sonst reichte vor dem Stichtag ein gestohlenes Passwort, um den Schutz davor abzuschalten.
      if (!proven && !(await externalDirectory()))
        return conflict(
          "Bitte melden Sie sich zuerst selbst mit Code, Passkey oder Firmenkonto an. Erst dann lässt sich die Pflicht ausschalten.",
        );
      await saveDuty(db, null);
      applied(c);
      void recheck();
      return c.json({ from: null });
    }
    if (Date.parse(body.from) <= Date.now()) return bad("Der Stichtag muss in der Zukunft liegen.");
    if (!proven)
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
