// @vitest-environment node
/** Das Einrichten der zweiten Stufe: die einzigen Aufrufe bei Stalwart, die eine gesperrte Sitzung machen darf. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { totp } from "@/lib/totp";
import { createSecondStepGate } from "../second-step-gate/gate";
import { DUTY_KEY, saveDuty } from "../second-step-gate/policy";
import { addSession, testDatabase } from "../test-database";
import { createSecondStepRoutes, type SecondStepRouteDeps } from "./routes";

const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const FROM = "2020-01-01T00:00:00.000Z";
const registration = { clientDataJson: "aa", attestationObject: "bb" };

type Call = [string, Record<string, unknown>, string];
/** Stalwart, dessen Konto hat, was `has` sagt. */
const fakeStalwart = (has: { code?: boolean; passkey?: boolean } = {}) => {
  const calls: Call[] = [];
  const answer = ([name, args]: Call): [string, unknown] => {
    if (name === "x:AccountPassword/get")
      return [name, { list: [{ otpAuth: has.code ? { otpUrl: "****" } : {} }] }];
    if (name === "x:Passkey/get")
      return [name, { list: has.passkey ? [{ id: "p", description: "", createdAt: "" }] : [] }];
    const wrong = JSON.stringify(args).includes("falsch");
    if (name === "x:Passkey/registrationOptions")
      return wrong
        ? ["error", { type: "forbidden", description: "Current secret is incorrect." }]
        : [name, { publicKey: { challenge: "c" } }];
    if (name === "x:AccountPassword/set" && wrong)
      return [name, { notUpdated: { singleton: { type: "forbidden" } } }];
    return [name, { updated: { singleton: null }, created: { p: { id: "p" } } }];
  };
  const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
    if (init.method !== "POST")
      return Response.json({
        username: "anna@firma.test",
        apiUrl: "http://stalwart/jmap/",
        downloadUrl: "http://stalwart/d",
        uploadUrl: "http://stalwart/u",
        eventSourceUrl: "http://stalwart/e",
        state: "1",
        capabilities: {},
        accounts: {},
        primaryAccounts: {},
      });
    const { methodCalls } = JSON.parse(String(init.body)) as { methodCalls: Call[] };
    calls.push(...methodCalls);
    return Response.json({
      methodResponses: methodCalls.map((call) => [...answer(call), call[2]]),
    });
  });
  return { fetcher, changes: () => calls.filter(([name]) => !name.endsWith("/get")) };
};

const setup = (stalwart = fakeStalwart(), patch: Partial<SecondStepRouteDeps> = {}) => {
  const { sqlite, db } = testDatabase();
  addSession(sqlite, { id: "s", user: "anna" });
  const done = vi.fn(async () => undefined);
  const app = createSecondStepRoutes({
    db,
    gate: createSecondStepGate(db),
    setupToken: async () => "token",
    secondStepOf: async () => null,
    sessionOf: async () => ({ id: "s", userId: "anna", email: "anna@firma.test" }),
    stalwartUrl: "http://stalwart",
    mayTryPassword: () => true,
    done,
    fetch: stalwart.fetcher as unknown as typeof fetch,
    ...patch,
  });
  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return { sqlite, db, app, post, done, stalwart };
};

describe("der eigene Stand", () => {
  it("nennt Stichtag, Sperre, Vermerk und eigene Zugänge ohne zweite Stufe", async () => {
    const { sqlite, db, app } = setup();
    expect(await (await app.request("/")).json()).toEqual({
      from: null,
      locked: false,
      secondStep: null,
      email: "anna@firma.test",
      agents: [],
      appPasswords: [],
    });
    addSession(sqlite, { id: "agent", user: "anna" });
    addSession(sqlite, { id: "agent2", user: "anna", mark: "code" });
    addSession(sqlite, { id: "fremd", user: "max" });
    addSession(sqlite, { id: "app", user: "anna" });
    sqlite.exec(`INSERT INTO mcp_key (id, user_id, session_id, name, scopes, created_at) VALUES
      ('k1', 'anna', 'agent', 'A', 'read', 0), ('k2', 'anna', 'agent2', 'B', 'read', 0),
      ('k3', 'max', 'fremd', 'C', 'read', 0)`);
    sqlite.exec(`INSERT INTO app_password (id, user_id, session_id, name, password_hash, created_at)
      VALUES ('p1', 'anna', 'app', 'Handy', 'h', 0)`);
    await saveDuty(db, { from: FROM });
    expect(await (await app.request("/")).json()).toEqual({
      from: FROM,
      locked: true,
      secondStep: null,
      email: "anna@firma.test",
      agents: ["k1"],
      appPasswords: ["p1"],
    });
  });

  it("sagt, wenn sich der Stichtag nicht lesen lässt", async () => {
    const { sqlite, app } = setup();
    sqlite
      .prepare("INSERT INTO company_setting (key, value, updated_at) VALUES (?, ?, 0)")
      .run(DUTY_KEY, '"kaputt"');
    const response = await app.request("/");
    expect(response.status).toBe(503);
    expect((await response.json()).error).toContain("nicht feststellen");
  });

  it("gibt es nur angemeldet", async () => {
    const { app, post } = setup(fakeStalwart(), { sessionOf: async () => null });
    expect((await app.request("/")).status).toBe(401);
    expect((await app.request("/methods")).status).toBe(401);
    for (const path of ["/code", "/passkey", "/passkey/options"])
      expect((await post(path, {})).status).toBe(401);
  });

  it("sagt, was schon eingerichtet ist", async () => {
    const { app } = setup(fakeStalwart({ passkey: true }));
    expect(await (await app.request("/methods")).json()).toEqual({ code: false, passkey: true });
  });

  it("führt ohne Zugang zu Stalwart zur Anmeldung", async () => {
    const { app } = setup(fakeStalwart(), { setupToken: async () => null });
    expect((await app.request("/methods")).status).toBe(401);
  });
});

describe("einen Code einrichten", () => {
  // let: je Test ein frischer Stand
  let world: ReturnType<typeof setup>;
  beforeEach(() => {
    world = setup();
  });

  it("prüft den Code, richtet ihn ein und meldet es", async () => {
    const response = await world.post("/code", {
      password: "p",
      secret: SECRET,
      code: await totp(SECRET),
    });
    expect(response.status).toBe(200);
    const [change, ...more] = world.stalwart.changes();
    expect(more).toEqual([]);
    expect(change?.[0]).toBe("x:AccountPassword/set");
    expect(change?.[1]).toMatchObject({
      update: {
        singleton: { currentSecret: "p", otpAuth: { otpUrl: expect.stringContaining(SECRET) } },
      },
    });
    await vi.waitFor(() =>
      expect(world.done).toHaveBeenCalledWith("anna@firma.test", "code", false),
    );
  });

  it("nimmt keinen Code, der nicht zum Schlüssel passt", async () => {
    const response = await world.post("/code", { password: "p", secret: SECRET, code: "000000" });
    expect(response.status).toBe(400);
    expect(world.stalwart.changes()).toEqual([]);
    expect(world.done).not.toHaveBeenCalled();
  });

  it("nimmt kein falsches Passwort", async () => {
    const response = await world.post("/code", {
      password: "falsch",
      secret: SECRET,
      code: await totp(SECRET),
    });
    expect(response.status).toBe(401);
    expect(world.done).not.toHaveBeenCalled();
  });

  it.each(["", "JBSWY3DP", `${SECRET}&issuer=x`])("nimmt keinen Schlüssel „%s“", async (secret) => {
    expect((await world.post("/code", { password: "p", secret, code: "123456" })).status).toBe(400);
  });

  it("begrenzt die Versuche mit dem Passwort", async () => {
    const { post, stalwart } = setup(fakeStalwart(), { mayTryPassword: () => false });
    const code = await totp(SECRET);
    expect((await post("/code", { password: "p", secret: SECRET, code })).status).toBe(429);
    expect((await post("/passkey/options", { password: "p" })).status).toBe(429);
    expect(stalwart.changes()).toEqual([]);
  });
});

describe("einen Passkey einrichten", () => {
  it("gibt nach dem Passwort die Aufgabe heraus und legt den Passkey an", async () => {
    const { post, stalwart, done } = setup();
    expect((await post("/passkey/options", { password: "falsch" })).status).toBe(401);
    const options = await post("/passkey/options", { password: "p" });
    expect(await options.json()).toEqual({ publicKey: { challenge: "c" } });
    expect((await post("/passkey", { name: "Notebook", registration })).status).toBe(200);
    expect(stalwart.changes().at(-1)).toMatchObject([
      "x:Passkey/set",
      { create: { p: { description: "Notebook", registration } } },
      "0",
    ]);
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith("anna@firma.test", "passkey", false));
  });
});

/** Angriff: Wer nur das Passwort hat, darf neben der zweiten Stufe der Person keine eigene anlegen. */
describe("ist schon eine zweite Stufe da", () => {
  it.each([{ code: true }, { passkey: true }])("bleibt es bei der: %o", async (has) => {
    const { post, stalwart, done } = setup(fakeStalwart(has));
    const code = await totp(SECRET);
    expect((await post("/code", { password: "p", secret: SECRET, code })).status).toBe(409);
    expect((await post("/passkey/options", { password: "p" })).status).toBe(409);
    expect((await post("/passkey", { name: "x", registration })).status).toBe(409);
    expect(stalwart.changes()).toEqual([]);
    expect(done).not.toHaveBeenCalled();
  });
});

/**
 * Ist das Passwort in Stalwart abgelaufen (expiry.ts), darf die Person dort ihre Passkeys weder lesen
 * noch anlegen. Der Server tut es für sie; ihr Passwort prüft Stalwart trotzdem, und der Ablauf bleibt,
 * bis es die zweite Stufe gibt.
 */
describe("mit abgelaufenem Passwort", () => {
  const expired = (credentials: object = { "0": { "@type": "Password" } }) => {
    const stalwart = fakeStalwart();
    const manage = vi.fn(async ([[name, args]]: [Call]) => {
      if (JSON.stringify(args).includes("falsch"))
        throw Object.assign(new Error("Current secret is incorrect."), { type: "forbidden" });
      return [[name, { publicKey: { challenge: "k" }, created: { p: { id: "p" } } }, "0"]];
    });
    const release = vi.fn(async (_email: string) => undefined);
    const expiry = {
      expiredAccount: async () => ({ id: "a7", credentials }) as never,
      release,
    };
    return {
      manage,
      release,
      ...setup(stalwart, { expired: { expiry, request: manage as never } }),
    };
  };

  it("richtet einen Passkey über den Server ein und gibt das Passwort danach frei", async () => {
    const { post, manage, release, stalwart } = expired();
    expect((await post("/passkey/options", { password: "falsch" })).status).toBe(401);
    const options = await post("/passkey/options", { password: "p" });
    expect(await options.json()).toEqual({ publicKey: { challenge: "k" } });
    expect(manage.mock.calls.at(-1)?.[0]).toEqual([
      ["x:Passkey/registrationOptions", { accountId: "a7", currentSecret: "p" }, "0"],
    ]);
    expect(release).not.toHaveBeenCalled();
    expect((await post("/passkey", { name: "Notebook", registration })).status).toBe(200);
    expect(manage.mock.calls.at(-1)?.[0]).toMatchObject([
      ["x:Passkey/set", { accountId: "a7", create: { p: { registration } } }, "0"],
    ]);
    expect(release).toHaveBeenCalledWith("anna@firma.test");
    expect(stalwart.changes()).toEqual([]);
  });

  it("gibt das Passwort auch nach einem Code frei, bevor die Antwort kommt", async () => {
    const { post, release } = expired();
    const code = await totp(SECRET);
    expect((await post("/code", { password: "falsch", secret: SECRET, code })).status).toBe(401);
    expect(release).not.toHaveBeenCalled();
    expect((await post("/code", { password: "p", secret: SECRET, code })).status).toBe(200);
    expect(release).toHaveBeenCalledWith("anna@firma.test");
  });

  it("ist auch fertig, wenn das Freigeben scheitert; das holt der Abgleich nach", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { post, release, done } = expired();
    release.mockRejectedValue(new Error("503"));
    expect((await post("/passkey", { name: "x", registration })).status).toBe(200);
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  });

  it("sagt, was eingerichtet ist, und legt neben einer Stufe keine zweite an", async () => {
    const { app, post, manage } = expired({
      "0": { "@type": "Password" },
      "1": { "@type": "Passkey" },
    });
    expect(await (await app.request("/methods")).json()).toEqual({ code: false, passkey: true });
    expect((await post("/passkey/options", { password: "p" })).status).toBe(409);
    expect((await post("/passkey", { name: "x", registration })).status).toBe(409);
    expect(manage).not.toHaveBeenCalled();
  });
});
