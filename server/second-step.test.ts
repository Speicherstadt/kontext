// @vitest-environment node
/**
 * Womit eine Sitzung angemeldet wurde: die echte Anmelderoute vor einem nachgestellten Stalwart, in
 * echtem SQLite mit den Migrationen des Projekts. Der echte Stalwart: e2e/session-second-step.spec.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth, createGrants } from "./auth";
import type { Sealer } from "./crypto";
import type { Db } from "./db";
import { readEnv } from "./env";
import { secondStepFor } from "./second-step";
import { createDiscoveryCache } from "./sso/oidc";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("./db", async () => ({
  schema: { ...(await import("./db/schema")), ...(await import("./db/oauth-schema")) },
}));

const MIGRATIONS = "server/db/migrations";
const files = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const MARK = files.findIndex((name) =>
  readFileSync(`${MIGRATIONS}/${name}`, "utf8").includes("`second_step`"),
);

const migrate = (sqlite: DatabaseSync, names: string[]) => {
  for (const name of names) sqlite.exec(readFileSync(`${MIGRATIONS}/${name}`, "utf8"));
};

const openDatabase = () => {
  const sqlite = new DatabaseSync(":memory:");
  migrate(sqlite, files);
  const db = drizzle(async (query, params, method) => {
    const statement = sqlite.prepare(query);
    const values = params as SQLInputValue[];
    if (method === "run") {
      statement.run(...values);
      return { rows: [] };
    }
    if (method === "get") {
      const row = statement.get(...values);
      return { rows: (row && Object.values(row)) as never };
    }
    return { rows: statement.all(...values).map((row) => Object.values(row)) };
  });
  return { sqlite, db: db as unknown as Db };
};

const insertSession = (sqlite: DatabaseSync, id: string) => {
  sqlite.exec(`INSERT OR IGNORE INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('u1', 'Anna', 'anna@firma.test', 1, 0, 0)`);
  sqlite.exec(`INSERT INTO session (id, expires_at, token, user_id, created_at, updated_at)
    VALUES ('${id}', 0, 'token-${id}', 'u1', 0, 0)`);
};

const sealer: Sealer = { seal: async (plain) => plain, open: async (sealed) => sealed };
const STALWART = "http://stalwart.test";
const EMAIL = "anna@firma.test";
const SECRETS = ["passwort-geheim", "123456", "access-geheim", "refresh-geheim"];
const tokens = {
  accessToken: "access-geheim",
  refreshToken: "refresh-geheim",
  accessExpiresAt: new Date(0),
};

type Answer = () => Response | Promise<Response>;
const passwordAnswer = (otpUrl: string | null): Answer => {
  const list = [{ id: "singleton", otpAuth: { otpUrl } }];
  return () => Response.json({ methodResponses: [["x:AccountPassword/get", { list }, "0"]] });
};

/** Nimmt jede Anmeldung an, wie Stalwart ein richtiges Passwort bei einem Konto ohne Code. */
const fakeStalwart = (
  accountPassword: Answer,
  again: () => Response | Promise<Response> | null = () => null,
) => {
  const asked: { url: string; authorization: string | null; body: string }[] = [];
  const answer = (path: string, body: string): Response | Promise<Response> => {
    if (path === "/api/auth") {
      const other = again();
      if (other) return other;
      const state = new URLSearchParams(JSON.parse(body).query).get("state");
      const location = `https://kontext.invalid/oauth?code=c&state=${state}`;
      return Response.json({ type: "authenticated", location });
    }
    if (path === "/auth/token")
      return Response.json({
        access_token: "access-geheim",
        refresh_token: "refresh-geheim",
        expires_in: 3600,
      });
    if (path === "/jmap/session") return Response.json({ username: EMAIL });
    return accountPassword();
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const body = String(init.body ?? "");
    const { pathname } = new URL(url);
    asked.push({
      url: pathname,
      authorization: new Headers(init.headers).get("authorization"),
      body,
    });
    const aborted = new Promise<never>((_, reject) =>
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
    );
    return Promise.race([answer(pathname, body), aborted]);
  });
  return { questions: () => asked.filter(({ url }) => url === "/jmap/"), asked };
};

const ISSUER = "https://login.test";
const client = { clientId: "kontext", clientSecret: "s", scopes: "openid" };

/** Der Anmeldedienst der Firma, zu dem Stalwart jede Adresse schickt. */
const atProvider = (async (url: string | URL | Request) =>
  String(url).endsWith("/token")
    ? Response.json({ access_token: "firma", refresh_token: "firma-neu", expires_in: 3600 })
    : Response.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
      })) as typeof fetch;

const setup = () => {
  const { sqlite, db } = openDatabase();
  const grants = createGrants(db, sealer, STALWART);
  const env = readEnv({
    BETTER_AUTH_SECRET: "x".repeat(48),
    BETTER_AUTH_URL: "https://kontext.test",
    STALWART_URL: STALWART,
    SIGN_IN_PER_MINUTE: "1000",
  });
  const auth = createAuth(env, db, grants, async () => "Anna", undefined, {
    store: { client: async () => ({ ...client, issuer: ISSUER }) },
    discovery: createDiscoveryCache(atProvider),
    fetch: atProvider,
  });
  const signIn = (body: Record<string, unknown>) =>
    auth.handler(
      new Request("https://kontext.test/api/auth/sign-in/stalwart", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://kontext.test" },
        body: JSON.stringify(body),
      }),
    );
  const get = (path: string, cookie = "") =>
    auth.handler(new Request(`https://kontext.test/api/auth${path}`, { headers: { cookie } }));
  const marks = () =>
    sqlite
      .prepare("SELECT second_step FROM stalwart_grant")
      .all()
      .map((row) => row.second_step);
  return { sqlite, grants, signIn, get, marks };
};

const password = { email: EMAIL, password: "passwort-geheim" };
const withCode = { ...password, code: "123456" };
const passkey = {
  passkey: {
    rawId: "aa",
    response: { clientDataJSON: "aa", authenticatorData: "aa", signature: "aa" },
  },
};
const CODE_SET = passwordAnswer("****");
const NO_CODE = passwordAnswer(null);

const warn = vi.spyOn(console, "warn");
beforeEach(() => {
  warn.mockReset().mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("der Vermerk einer Anmeldung", () => {
  it("ist „code“, wenn der Code mitkam und das Konto einen verlangt", async () => {
    const stalwart = fakeStalwart(CODE_SET);
    const { signIn, marks } = setup();
    expect((await signIn(withCode)).status).toBe(200);
    expect(marks()).toEqual(["code"]);
    expect(stalwart.questions()).toHaveLength(1);
    expect(stalwart.questions()[0]?.authorization).toBe("Bearer access-geheim");
  });

  it("bleibt leer bei einem erfundenen Code auf einem Konto ohne Code", async () => {
    fakeStalwart(NO_CODE);
    const { signIn, marks } = setup();
    expect((await signIn(withCode)).status).toBe(200);
    expect(marks()).toEqual([null]);
  });

  // Sonst trüge die Sitzung eines gestohlenen Passworts den Code, den die Person gerade einrichtet.
  it("bleibt leer, wenn der Code erst zwischen Anmeldung und Nachfrage eingerichtet wird", async () => {
    let turnedOn = false;
    fakeStalwart(
      () => {
        turnedOn = true;
        return CODE_SET();
      },
      () => (turnedOn ? Response.json({ type: "failure" }) : null),
    );
    const { signIn, marks } = setup();
    expect((await signIn(withCode)).status).toBe(200);
    expect(marks()).toEqual([null]);
  });

  it("bleibt leer nur mit Passwort, ohne Stalwart noch einmal zu fragen", async () => {
    const stalwart = fakeStalwart(CODE_SET);
    const { signIn, marks } = setup();
    expect((await signIn(password)).status).toBe(200);
    expect(marks()).toEqual([null]);
    expect(stalwart.questions()).toHaveLength(0);
  });

  it("ist „passkey“ nach einem Passkey, ohne Stalwart noch einmal zu fragen", async () => {
    const stalwart = fakeStalwart(NO_CODE);
    const { signIn, marks } = setup();
    expect((await signIn(passkey)).status).toBe(200);
    expect(marks()).toEqual(["passkey"]);
    expect(stalwart.questions()).toHaveLength(0);
  });

  it("ist „sso“ nach der Anmeldung über das Firmenkonto", async () => {
    const stalwart = fakeStalwart(NO_CODE);
    const { get, marks } = setup();
    const started = await get("/sign-in/sso?email=anna%40firma.test");
    const cookie = (started.headers.get("set-cookie") ?? "").split(";")[0];
    const state = new URL(started.headers.get("location") ?? "").searchParams.get("state");
    const back = await get(`/sso/callback?code=c&state=${state}`, cookie);
    expect(back.headers.get("location")).toBe("/");
    expect(marks()).toEqual(["sso"]);
    expect(stalwart.questions()).toHaveLength(0);
  });

  // „anna%admin“ meldet Annas Konto mit Passwort und Code von admin an: Annas Code hat niemand geprüft.
  it.each(["anna@firma.test%admin", "anna%admin@firma.test"])(
    "bleibt leer, wenn sich ein anderes Konto stellvertretend anmeldet (%s)",
    async (email) => {
      fakeStalwart(CODE_SET);
      const { signIn, marks } = setup();
      expect((await signIn({ ...withCode, email })).status).toBe(200);
      expect(marks()).toEqual([null]);
    },
  );

  it.each<[string, Answer]>([
    ["nicht antwortet", () => Promise.reject(new TypeError("fetch failed"))],
    ["einen Fehler meldet", () => new Response("kaputt", { status: 503 })],
    ["kein JSON schickt", () => new Response("<html>")],
    [
      "die Methode ablehnt",
      () => Response.json({ methodResponses: [["error", { type: "forbidden" }, "0"]] }),
    ],
    ["kein Passwort kennt", () => Response.json({ methodResponses: [["x", { list: [] }, "0"]] })],
  ])("bleibt leer, die Anmeldung gelingt, wenn Stalwart danach %s", async (_, answer) => {
    fakeStalwart(answer);
    const { signIn, marks } = setup();
    const response = await signIn(withCode);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("session_token");
    expect(marks()).toEqual([null]);
    const logged = JSON.stringify(warn.mock.calls);
    for (const secret of [...SECRETS, EMAIL]) expect(logged).not.toContain(secret);
  });

  const hangs = () => new Promise<never>(() => {});
  it.each(["der Frage nach dem Code", "der zweiten Prüfung"])(
    "wartet nicht ohne Ende bei %s",
    async (at) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException("zu lange", "TimeoutError")), ms);
        return controller.signal;
      });
      let asked = false;
      fakeStalwart(
        () => {
          asked = true;
          return at === "der zweiten Prüfung" ? CODE_SET() : hangs();
        },
        () => (asked ? hangs() : null),
      );
      const { signIn, marks } = setup();
      const response = signIn(withCode);
      await vi.waitFor(() => expect(timeout).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await response).status).toBe(200);
      expect(marks()).toEqual([null]);
      timeout.mockRestore();
    },
  );
});

describe("der Vermerk am gespeicherten Zugang", () => {
  it.each(["code", "passkey", "sso", null] as const)(
    "übersteht das Erneuern des Tokens (%s)",
    async (secondStep) => {
      const { sqlite, db } = openDatabase();
      insertSession(sqlite, "s1");
      const renew = async () => ({
        status: "ok" as const,
        tokens: { ...tokens, accessToken: "neu", accessExpiresAt: new Date(Date.now() + 60_000) },
      });
      const provider = { refresh: renew, revoke: async () => true };
      const grants = createGrants(db, sealer, STALWART, renew, async () => true, provider);
      const issuer = secondStep === "sso" ? "https://login.test" : undefined;
      await grants.save("s1", tokens, { issuer, secondStep });
      expect(await grants.accessToken("s1")).toBe("neu");
      expect(await grants.secondStep("s1")).toBe(secondStep);
      expect(sqlite.prepare("SELECT issuer, access_token FROM stalwart_grant").get()).toEqual({
        issuer: issuer ?? null,
        access_token: "neu",
      });
    },
  );

  it("ist leer ohne Angabe und ohne Zugang", async () => {
    const { sqlite, grants } = setup();
    insertSession(sqlite, "s1");
    expect(await grants.secondStep("s1")).toBeNull();
    await grants.save("s1", tokens);
    expect(await grants.secondStep("s1")).toBeNull();
  });
});

describe("der Vermerk eines Agenten oder App-Passworts", () => {
  const markFor = async (mark: "passkey" | null, code: string | undefined, answer: Answer) => {
    const stalwart = fakeStalwart(answer);
    const of = secondStepFor({
      stalwartUrl: STALWART,
      sessionOf: async () => "s1",
      grants: { secondStep: async (id) => (id === "s1" ? mark : null) },
    });
    const request = new Request("https://kontext.test/");
    const result = await of(request, { ...password, code }, "access-geheim");
    return { result, questions: stalwart.questions().length };
  };

  it("ist der der Sitzung, in der er angelegt wird", async () => {
    expect(await markFor("passkey", undefined, NO_CODE)).toEqual({
      result: "passkey",
      questions: 0,
    });
    expect((await markFor("passkey", "123456", CODE_SET)).questions).toBe(0);
  });

  it("ist sonst „code“, wenn der Code beim Anlegen nachweislich zählte", async () => {
    expect((await markFor(null, "123456", CODE_SET)).result).toBe("code");
  });

  it("bleibt im Zweifel leer", async () => {
    expect((await markFor(null, "123456", NO_CODE)).result).toBeNull();
    expect((await markFor(null, undefined, CODE_SET)).result).toBeNull();
    const down = () => new Response("", { status: 503 });
    expect((await markFor(null, "123456", down)).result).toBeNull();
  });
});

it("die Migration vermerkt „sso“ bei Firmenkonten und lässt alle anderen leer", () => {
  expect(MARK).toBeGreaterThan(0);
  const sqlite = new DatabaseSync(":memory:");
  migrate(sqlite, files.slice(0, MARK));
  const grants = [
    ["alt", null],
    ["leer", ""],
    ["firma", "https://login.test"],
  ] as const;
  for (const [id, issuer] of grants) {
    insertSession(sqlite, id);
    sqlite
      .prepare("INSERT INTO stalwart_grant VALUES (?, 'zugang', 'erneuern', 7, 8, ?)")
      .run(id, issuer);
  }
  const before = sqlite.prepare("SELECT * FROM stalwart_grant ORDER BY session_id").all();
  migrate(sqlite, files.slice(MARK, MARK + 1));
  expect(sqlite.prepare("SELECT * FROM stalwart_grant ORDER BY session_id").all()).toEqual(
    before.map((row) => ({ ...row, second_step: row.session_id === "firma" ? "sso" : null })),
  );
});
