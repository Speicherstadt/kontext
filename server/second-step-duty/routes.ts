/**
 * /api/second-step: der eigene Stand und das Einrichten der zweiten Stufe, auch für eine Sitzung, die ab
 * dem Stichtag gesperrt ist. /jmap bleibt für sie zu; hier baut der Server genau die Aufrufe bei
 * Stalwart, die das Einrichten braucht, mit dem Passwort der Person.
 *
 * - Die Sitzung wird davon nicht frei: Danach meldet sich die Person mit der neuen Stufe an, und erst
 *   das vermerkt die Anmeldung (server/second-step.ts).
 * - Hat das Konto schon eine Stufe, gibt es hier keine zweite. Sonst legte jemand mit dem Passwort allein
 *   eine eigene neben die der Person.
 * - Ist das Passwort in Stalwart abgelaufen (expiry.ts), hilft der Schlüssel des Servers
 *   (expired-setup.ts).
 */
import { type Context, Hono } from "hono";
import { z } from "zod";
import { createPasskey, passkeyOptions } from "@/jmap/passkeys";
import { enableTwoFactor } from "@/jmap/settings";
import { otpauthUrl, verifyTotp } from "@/lib/totp";
import type { Grants } from "../auth";
import type { Db } from "../db";
import { clientWith } from "../mcp/routes";
import { unprovenAccess } from "../second-step-gate/access";
import type { SecondStepGate } from "../second-step-gate/gate";
import { readDuty } from "../second-step-gate/policy";
import { isStalwartUnavailable, unavailable } from "../stalwart-away";
import { createStalwartSetup, type ExpiredSetup, type StalwartSetup } from "./expired-setup";
import { unreadable } from "./middleware";
import type { Method } from "./notice";

export type SecondStepRouteDeps = {
  db: Db;
  gate: Pick<SecondStepGate, "locked">;
  /** Der Zugang zu Stalwart, auch für eine gesperrte Sitzung (gate.ts). */
  setupToken: (sessionId: string) => Promise<string | null>;
  /** Womit eine Sitzung angemeldet wurde (`grants.secondStep`). */
  secondStepOf: Grants["secondStep"];
  sessionOf: (request: Request) => Promise<Person | null>;
  stalwartUrl: string;
  /** Ob diese Person jetzt noch ein Passwort versuchen darf (server/mcp/attempts.ts). */
  mayTryPassword: (userId: string) => boolean;
  /** Nach dem Einrichten: Protokoll und Mail an Person und Firmenverwaltung (notice.ts). */
  done: (email: string, method: Method, locked: boolean) => Promise<void>;
  /** Der Zugang über den Schlüssel des Servers, wenn das Passwort abgelaufen ist; null ohne ihn. */
  expired?: ExpiredSetup | null;
  fetch?: typeof fetch;
};

type Person = { id: string; userId: string; email: string };

const password = z.string().min(1).max(1024);
const codeSchema = z.object({
  password,
  /** Mindestens 128 Bit (RFC 4226 §4), wie ihn die App erzeugt. */
  secret: z.string().regex(/^[A-Z2-7]{26,64}$/),
  code: z.string().regex(/^\d{6}$/),
});
const optionsSchema = z.object({ password });
const encoded = z
  .string()
  .min(1)
  .max(20_000)
  .regex(/^[A-Za-z0-9_-]+$/);
const passkeySchema = z.object({
  name: z.string().trim().min(1).max(60),
  registration: z.object({ clientDataJson: encoded, attestationObject: encoded }),
});

const WRONG_PASSWORD = "Das Passwort stimmt nicht.";

type Setup = { person: Person; stalwart: StalwartSetup };

/** Die Meldung hält die Person nicht auf; scheitert sie, steht das im Log. */
const createReport =
  ({ gate, done }: Pick<SecondStepRouteDeps, "gate" | "done">) =>
  ({ person }: Setup, method: Method) =>
    void gate
      .locked(person.id)
      .then((locked) => done(person.email, method, locked))
      .catch((error: Error) =>
        console.error(`Zweite Stufe von ${person.email} nicht gemeldet: ${error.message}`),
      );

export const createSecondStepRoutes = (deps: SecondStepRouteDeps) => {
  const { db, gate, setupToken, sessionOf, mayTryPassword } = deps;
  const app = new Hono();
  const signedOut = (c: Context) => c.json({ error: "Nicht angemeldet" }, 401);

  /** Führt `work` als die angemeldete Person bei Stalwart aus. */
  const asPerson = async (c: Context, work: (setup: Setup) => Promise<Response>) => {
    const person = await sessionOf(c.req.raw);
    if (!person) return signedOut(c);
    try {
      const token = await setupToken(person.id);
      if (!token) return signedOut(c);
      return await work({
        person,
        stalwart: await createStalwartSetup(
          clientWith(deps.stalwartUrl, token, deps.fetch ?? fetch),
          person.email,
          deps.expired ?? null,
        ),
      });
    } catch (error) {
      if (isStalwartUnavailable(error)) return unavailable();
      console.warn(`Zweite Stufe einrichten: ${(error as Error).message}`);
      return c.json({ error: (error as Error).message }, 502);
    }
  };

  /** Wie `asPerson`, mit geprüftem Inhalt und nur, solange das Konto keine zweite Stufe hat. */
  const settingUp = <T>(
    c: Context,
    schema: z.ZodType<T>,
    work: (body: T, setup: Setup) => Promise<Response>,
  ) =>
    asPerson(c, async (setup) => {
      const parsed = schema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: "Angaben unvollständig." }, 400);
      if (typeof parsed.data === "object" && parsed.data && "password" in parsed.data)
        if (!mayTryPassword(setup.person.userId))
          return c.json({ error: "Zu viele Versuche – bitte in einer Minute noch einmal." }, 429);
      const { code, passkey } = await setup.stalwart.methods();
      if (code || passkey)
        return c.json(
          { error: "Ihr Konto hat schon eine zweite Stufe. Bitte melden Sie sich damit neu an." },
          409,
        );
      return work(parsed.data, setup);
    });

  const report = createReport(deps);

  app.get("/", async (c) => {
    const person = await sessionOf(c.req.raw);
    if (!person) return signedOut(c);
    const state = await Promise.all([readDuty(db), gate.locked(person.id)]).catch(() => null);
    if (!state) return unreadable();
    const [duty, locked] = state;
    const [secondStep, access] = await Promise.all([
      deps.secondStepOf(person.id),
      unprovenAccess(db, person.userId),
    ]);
    return c.json({ from: duty?.from ?? null, locked, secondStep, email: person.email, ...access });
  });

  app.get("/methods", (c) => asPerson(c, async (setup) => c.json(await setup.stalwart.methods())));

  app.post("/code", (c) =>
    settingUp(c, codeSchema, async (body, setup) => {
      // Stalwart prüft den ersten Code nicht; ein falsch abgelesener Schlüssel sperrte die Person aus.
      if (!(await verifyTotp(body.secret, body.code)))
        return c.json({ error: "Der Code stimmt nicht.", field: "code" }, 400);
      const url = otpauthUrl(body.secret, setup.person.email);
      if ((await enableTwoFactor(setup.stalwart.own, body.password, url, body.code)) !== "ok")
        return c.json({ error: WRONG_PASSWORD, field: "password" }, 401);
      await setup.stalwart.release();
      report(setup, "code");
      return c.json({ ok: true });
    }),
  );

  app.post("/passkey/options", (c) =>
    settingUp(c, optionsSchema, async (body, { stalwart }) => {
      const result = await passkeyOptions(stalwart.passkeys, body.password);
      if (result.status === "wrong-password")
        return c.json({ error: WRONG_PASSWORD, field: "password" }, 401);
      if (result.status === "refused") return c.json({ error: result.reason }, 422);
      return c.json({ publicKey: result.publicKey });
    }),
  );

  app.post("/passkey", (c) =>
    settingUp(c, passkeySchema, async (body, setup) => {
      await createPasskey(setup.stalwart.passkeys, body.name, body.registration);
      await setup.stalwart.release();
      report(setup, "passkey");
      return c.json({ ok: true });
    }),
  );

  return app;
};
