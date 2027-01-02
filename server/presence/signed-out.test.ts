// @vitest-environment node
/** Wer sich am Handy abmeldet, bekommt dort keine Mitteilungen mehr: Das sehen die anderen sofort. */
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { createSealer } from "../crypto";
import { readEnv } from "../env";
import type { People } from "../model/presence";
import { addSession, testDatabase } from "../test-database";

const world = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
  openDatabase: () => world.db,
}));

const SECRET = "test-secret-only-for-tests-0123456789";
const ORIGIN = "http://localhost:3000";
const STALWART = "http://stalwart.test";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

const env = readEnv({
  BETTER_AUTH_SECRET: SECRET,
  BETTER_AUTH_URL: ORIGIN,
  STALWART_URL: STALWART,
  DATABASE_PATH: ":memory:",
});

/** Better Auths Cookie: Token und HMAC-SHA-256 (better-call, signCookieValue). */
const cookieFor = async (session: string) => {
  const bytes = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", bytes.encode(SECRET), algorithm, false, [
    "sign",
  ]);
  const token = `token-${session}`;
  const signature = await crypto.subtle.sign("HMAC", key, bytes.encode(token));
  const signed = `${token}.${Buffer.from(signature).toString("base64")}`;
  return `better-auth.session_token=${encodeURIComponent(signed)}`;
};

/** Stalwart: Der Token „access-max-1“ gehört Max, sein Konto heißt wie er. */
const stalwart = async (input: string | URL | Request, init?: RequestInit) => {
  const request = new Request(input, init);
  const me = /access-(\w+)-/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!me || !request.url.endsWith("/jmap/session")) return new Response(null, { status: 404 });
  return Response.json({
    apiUrl: `${STALWART}/jmap/`,
    capabilities: {},
    accounts: { [me]: { name: me, isPersonal: true, isReadOnly: false, accountCapabilities: {} } },
    primaryAccounts: {},
  });
};

describe("Abmelden am Handy", () => {
  let app: Awaited<ReturnType<typeof createApp>>["app"];
  let sqlite: DatabaseSync;
  const closing = new AbortController();

  beforeEach(async () => {
    vi.stubGlobal("fetch", stalwart);
    const database = testDatabase();
    world.db = database.db;
    sqlite = database.sqlite;
    app = (await createApp(env)).app;
    const sealer = await createSealer(SECRET, "stalwart-grant");
    for (const id of ["anna-1", "max-1", "max-handy"]) {
      addSession(sqlite, { id, user: id.split("-")[0]! });
      sqlite
        .prepare(
          "UPDATE stalwart_grant SET access_token = ?, refresh_token = ? WHERE session_id = ?",
        )
        .run(await sealer.seal(`access-${id}`), await sealer.seal(`refresh-${id}`), id);
    }
    sqlite.prepare("UPDATE session SET user_agent = ? WHERE id = 'max-handy'").run(IPHONE);
  });
  afterEach(() => {
    closing.abort();
    vi.unstubAllGlobals();
  });

  const ask = async (session: string, method: string, path: string, body?: unknown) =>
    app.request(`${ORIGIN}${path}`, {
      method,
      signal: closing.signal,
      headers: {
        cookie: await cookieFor(session),
        origin: ORIGIN,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** Was Annas offene App von den anderen weiß: einmal geholt, dann über die Live-Verbindung. */
  const annasApp = async () => {
    const stream = await ask("anna-1", "GET", "/api/live");
    const known = (await (await ask("anna-1", "GET", "/api/presence")).json()) as People;
    const read = async () => {
      let text = "";
      for await (const chunk of stream.body!.pipeThrough(new TextDecoderStream())) {
        const events = (text + chunk).split("\n\n");
        text = events.pop()!;
        for (const event of events) {
          const data = /^data: (.*)$/m.exec(event)?.[1];
          if (/^event: (presence|people)$/m.test(event)) Object.assign(known, JSON.parse(data!));
        }
      }
    };
    void read().catch(() => undefined);
    return known;
  };

  const withNotifications = async () => {
    const anna = await annasApp();
    const subscribed = await ask("max-handy", "POST", "/api/push/subscriptions", {
      endpoint: "https://web.push.apple.com/max",
      keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
    });
    expect(subscribed.status).toBe(201);
    await vi.waitFor(() => expect(anna.onMobile).toEqual(["max"]));
    return anna;
  };

  it("zeigt den anderen danach nicht mehr „wird am Handy benachrichtigt“", async () => {
    const anna = await withNotifications();
    expect((await ask("max-handy", "POST", "/api/auth/sign-out", {})).status).toBe(200);
    expect(sqlite.prepare("SELECT * FROM push_subscriptions").all()).toEqual([]);
    await vi.waitFor(() => expect(anna.onMobile).toEqual([]));
  });

  it("auch, wenn Max das Handy von einem anderen Gerät aus abmeldet", async () => {
    const anna = await withNotifications();
    expect((await ask("max-1", "DELETE", "/api/access/sessions/max-handy")).status).toBe(200);
    expect(sqlite.prepare("SELECT * FROM push_subscriptions").all()).toEqual([]);
    await vi.waitFor(() => expect(anna.onMobile).toEqual([]));
  });

  it("auch, wenn Stalwart den Zugang des Handys nicht mehr annimmt", async () => {
    const anna = await withNotifications();
    vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
    expect((await ask("max-handy", "POST", "/jmap", {})).status).toBe(401);
    expect(sqlite.prepare("SELECT * FROM push_subscriptions").all()).toEqual([]);
    await vi.waitFor(() => expect(anna.onMobile).toEqual([]));
  });
});
