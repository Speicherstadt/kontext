// @vitest-environment node
/**
 * Ab dem Stichtag erreicht eine Sitzung ohne zweite Stufe nur, was hier namentlich steht. Gezählt wird
 * gegen alle registrierten Routen der echten App: Eine neue ist gesperrt, ohne dass jemand daran denkt.
 */
import type { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { readEnv } from "../env";
import { saveDuty } from "../second-step-gate/policy";
import { addSession, testDatabase } from "../test-database";
import { createSecondStepMiddleware, OPEN_ROUTES } from "./middleware";

const world = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
  openDatabase: () => world.db,
}));

const SECRET = "test-secret-only-for-tests-0123456789";
const ORIGIN = "http://localhost:3000";

const env = readEnv({
  BETTER_AUTH_SECRET: SECRET,
  BETTER_AUTH_URL: ORIGIN,
  STALWART_URL: "http://127.0.0.1:9",
  STALWART_ADMIN_KEY: "admin:geheim",
  DATABASE_PATH: ":memory:",
  STATIC_DIR: "dist",
  LIVEKIT_URL: "http://127.0.0.1:9",
  LIVEKIT_API_KEY: "key",
  LIVEKIT_API_SECRET: "secret-secret-secret-secret-secret-1",
  SCHREIBZEUG_URL: "http://127.0.0.1:9",
  SCHREIBZEUG_CLIENT_SECRET: "schreibzeug-secret-0123456789-0123456789",
});

/** Better Auths Cookie: Token und HMAC-SHA-256 (better-call, signCookieValue). */
const cookieFor = async (token: string) => {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  const signed = `${token}.${Buffer.from(signature).toString("base64")}`;
  return `better-auth.session_token=${encodeURIComponent(signed)}`;
};

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const isStatic = (path: string) => path === "/*" || path === "/assets/*";
/** „/api/x/:id/*“ als Adresse, die darauf passt. */
const addressOf = (path: string) =>
  path.replace(/:[^/{]+(\{[^}]*\})?\??/g, "x1").replace(/\*/g, "irgendwas");

describe("Routen ab dem Stichtag", () => {
  // let: einmal aufgebaut, von allen Fällen gelesen
  let app: Awaited<ReturnType<typeof createApp>>["app"];
  let sqlite: DatabaseSync;
  beforeAll(async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const database = testDatabase();
    world.db = database.db;
    sqlite = database.sqlite;
    app = (await createApp(env)).app;
    addSession(sqlite, { id: "ohne", user: "anna" });
    addSession(sqlite, { id: "mit", user: "max", mark: "code" });
    await saveDuty(database.db, { from: "2020-01-01T00:00:00.000Z" });
  });
  afterEach(() => vi.unstubAllGlobals());

  const ask = async (session: string, method: string, path: string, headers = {}) =>
    app.request(`${ORIGIN}${path}`, {
      method,
      headers: { cookie: await cookieFor(`token-${session}`), origin: ORIGIN, ...headers },
    });
  const isLocked = async (response: Response) =>
    response.status === 403 &&
    ((await response.json().catch(() => null)) as { code?: string } | null)?.code ===
      "second-step-required";

  it("jede Route außer den offenen ist gesperrt", async () => {
    const seen = new Set<string>();
    for (const { method, path } of app.routes) {
      if (isStatic(path)) continue;
      for (const one of method === "ALL" ? METHODS : [method])
        seen.add(`${one} ${addressOf(path)}`);
    }
    // Eine leere oder halbe Liste bewiese nichts.
    expect(seen.size).toBeGreaterThan(250);
    const open: string[] = [];
    for (const route of seen) {
      if (OPEN_ROUTES.has(route)) continue;
      const [method, path] = route.split(" ") as [string, string];
      const response = await ask("ohne", method, path);
      // Auf HEAD kommt kein Inhalt, nur der Status.
      if (!(method === "HEAD" ? response.status === 403 : await isLocked(response)))
        open.push(route);
    }
    expect(open).toEqual([]);
  }, 60_000);

  it("offen ist nur, was zum Anmelden, Abmelden und Einrichten gehört", () => {
    expect([...OPEN_ROUTES].sort()).toEqual([
      "GET /api/app",
      "GET /api/auth/get-session",
      "GET /api/auth/sign-in/sso",
      "GET /api/auth/sso/callback",
      "GET /api/second-step",
      "GET /api/second-step/methods",
      "GET /api/version",
      "GET /healthz",
      "POST /api/auth/sign-in/sso/check",
      "POST /api/auth/sign-in/stalwart",
      "POST /api/auth/sign-in/stalwart/passkey-options",
      "POST /api/auth/sign-out",
      "POST /api/second-step/code",
      "POST /api/second-step/passkey",
      "POST /api/second-step/passkey/options",
    ]);
  });

  it.each([
    ["GET", "/jmap/eventsource?types=*"],
    ["GET", "/jmap/download/a/b/c"],
    ["POST", "/jmap/upload/a/"],
    ["POST", "/jmap/"],
    ["GET", "/api/auth/oauth2/authorize?client_id=schreibzeug"],
    ["POST", "/api/auth/get-session"],
    ["GET", "/api/auth/list-sessions"],
    ["GET", "/API/live"],
    ["GET", "/api/auth/../live"],
    ["GET", "/api/second-step/../live"],
    ["GET", "/api/auth//get-session"],
    ["HEAD", "/api/live"],
    ["GET", "/dav/"],
    ["POST", "/mcp"],
  ])("gesperrt: %s %s", async (method, path) => {
    const response = await ask("ohne", method, path);
    // Eine Schreibweise, die auf keine Route passt, bekommt die leere Seite der App, keine Daten.
    if (path === "/API/live" || path === "/api/auth//get-session") {
      expect(await response.text()).not.toContain("token-ohne");
      return;
    }
    expect(response.status).toBe(403);
  });

  it("ein Seitenaufruf, etwa die Freigabe für einen Agenten, führt zur Einrichtung", async () => {
    const response = await ask("ohne", "GET", "/api/auth/oauth2/authorize?client_id=a", {
      "sec-fetch-mode": "navigate",
      "sec-fetch-dest": "document",
    });
    expect([response.status, response.headers.get("location")]).toEqual([302, "/second-step"]);
  });

  it("mit zweiter Stufe und ganz ohne Sitzung ändert sich nichts", async () => {
    expect(await isLocked(await ask("mit", "GET", "/api/mcp-keys"))).toBe(false);
    const response = await app.request(`${ORIGIN}/api/mcp-keys`);
    expect(response.status).toBe(401);
  });

  it("ist der Stand nicht zu lesen, bleibt zu, mit verständlicher Meldung", async () => {
    sqlite.exec("UPDATE company_setting SET value = 'kaputt' WHERE key = 'secondStepDuty'");
    for (const session of ["mit", "ohne"]) {
      const response = await ask(session, "GET", "/api/mcp-keys");
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: expect.stringMatching(/zweite Stufe/) });
    }
    expect((await app.request(`${ORIGIN}/healthz`)).status).toBe(200);
  });
});

describe("Offene Verbindungen", () => {
  afterEach(() => vi.useRealTimers());

  /** Ein Ereignisstrom, der nie von selbst endet. */
  const streaming = (locked: () => Promise<boolean>) => {
    const app = new Hono();
    app.use(
      createSecondStepMiddleware({
        gate: { locked, inForce: async () => false },
        sessionOf: async () => "s",
      }),
    );
    const source = { push: (_: string) => {}, cancelled: false };
    app.get(
      "/api/live",
      () =>
        new Response(
          new ReadableStream({
            start: (controller) => {
              source.push = (text) => controller.enqueue(new TextEncoder().encode(text));
            },
            cancel: () => {
              source.cancelled = true;
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
    return { app, source };
  };

  it("enden auch dann, wenn gerade nichts kommt", async () => {
    vi.useFakeTimers();
    const state = { locked: false };
    const { app, source } = streaming(async () => state.locked);
    const reader = (await app.request("/api/live")).body!.getReader();
    source.push("a");
    expect(new TextDecoder().decode((await reader.read()).value)).toBe("a");
    const next = reader.read();
    state.locked = true;
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await next).done).toBe(true);
    expect(source.cancelled).toBe(true);
  });

  it("geben nach dem Stichtag kein Ereignis mehr weiter", async () => {
    const state = { locked: false };
    const { app, source } = streaming(async () => state.locked);
    const reader = (await app.request("/api/live")).body!.getReader();
    state.locked = true;
    source.push("geheim");
    expect((await reader.read()).done).toBe(true);
  });

  it("enden, wenn der Stand nicht zu lesen ist", async () => {
    const { app, source } = streaming(async () => {
      throw new Error("nicht lesbar");
    });
    const response = await app.request("/api/live");
    source.push("geheim");
    expect((await response.body!.getReader().read()).done).toBe(true);
  });

  it("schließt der Browser, endet auch die Quelle", async () => {
    const { app, source } = streaming(async () => false);
    await (await app.request("/api/live")).body!.cancel();
    expect(source.cancelled).toBe(true);
  });
});
