// @vitest-environment node
/**
 * Wege an der Sperre für Sitzungen im Browser vorbei: CalDAV, Agenten, Mitteilungen, die Arbeit des
 * Servers im Namen einer Person, und eine Anmeldung, die selbst schon einen Code für Dokumente ausgibt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth, createGrants } from "../auth";
import type { Sealer } from "../crypto";
import { createDavAuth } from "../dav/auth";
import { readEnv } from "../env";
import { createMcpEndpoint, type McpDeps } from "../mcp/routes";
import { redirectUriOf, registerClient } from "../oidc/provider";
import { createPushStore } from "../push/store";
import { createSecondStepGate } from "../second-step-gate/gate";
import { saveDuty } from "../second-step-gate/policy";
import { createSnoozeStore } from "../snooze/store";
import { addSession, testDatabase } from "../test-database";

vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const DOCUMENTS = {
  url: "https://dokumente.test",
  clientId: "schreibzeug",
  clientSecret: "geheim",
};
const PAST = { from: "2020-01-01T00:00:00.000Z" };
const setup = () => {
  const { sqlite, db } = testDatabase();
  addSession(sqlite, { id: "alt", user: "anna", mark: "code" });
  addSession(sqlite, { id: "neu", user: "anna" });
  sqlite.exec("UPDATE session SET updated_at = 9 WHERE id = 'neu'");
  return { sqlite, db, gate: createSecondStepGate(db) };
};
// let: je Test eine frische Datenbank
let world: ReturnType<typeof setup>;
beforeEach(() => {
  world = setup();
});
afterEach(() => vi.unstubAllGlobals());

describe("CalDAV unter /dav", () => {
  const MAIL = "urn:ietf:params:jmap:mail";
  const basic = (password: string) =>
    `Basic ${Buffer.from(`anna@firma.test:${password}`).toString("base64")}`;
  const authWith = () => {
    const stalwart = vi.fn(async () =>
      Response.json({
        apiUrl: "http://stalwart/jmap/",
        primaryAccounts: { [MAIL]: "a" },
        accounts: {},
      }),
    );
    vi.stubGlobal("fetch", stalwart);
    const owner = (sessionId: string) => ({ id: sessionId, email: "anna@firma.test", sessionId });
    const auth = createDavAuth(
      { STALWART_URL: "http://stalwart" },
      undefined,
      undefined,
      {
        resolve: async (_login, password) =>
          password === "alt" || password === "neu" ? owner(password) : null,
        tokenOf: async (sessionId) => `access-${sessionId}`,
      },
      world.gate,
    );
    return { auth, stalwart };
  };

  it("nimmt ab dem Stichtag nur App-Passwörter mit zweiter Stufe, auch gleich danach", async () => {
    const { auth } = authWith();
    // Vorher gehen alle drei, und die Antwort ist eine Minute gemerkt.
    for (const password of ["alt", "neu", "hauptpasswort"])
      expect(await auth(basic(password))).not.toBeNull();
    await saveDuty(world.db, PAST);
    expect(await auth(basic("alt"))).not.toBeNull();
    expect(await auth(basic("neu"))).toBeNull();
    expect(await auth(basic("hauptpasswort"))).toBeNull();
  });

  it("fragt Stalwart dann nicht mehr nach dem Passwort des Kontos", async () => {
    await saveDuty(world.db, PAST);
    const { auth, stalwart } = authWith();
    expect(await auth(basic("hauptpasswort"))).toBeNull();
    expect(stalwart).not.toHaveBeenCalled();
  });
});

describe("Agenten unter /mcp", () => {
  const caller = (sessionId: string, clientId: string | null) => ({
    connectionId: "k",
    userId: "anna",
    sessionId,
    email: "anna@firma.test",
    scopes: ["read" as const],
    clientId,
  });
  const ask = async (sessionId: string, clientId: string | null) => {
    const removed = vi.fn(async () => null);
    const revoked = vi.fn(async () => undefined);
    const challenge = () =>
      new Response(null, { status: 401, headers: { "www-authenticate": "x" } });
    const endpoint = createMcpEndpoint({
      connections: { resolveKey: async () => caller(sessionId, null), remove: removed },
      grants: { accessToken: async () => "token" },
      locked: world.gate.locked,
      oauthCaller: async (_request: Request, token: string | null) =>
        token ? caller(sessionId, clientId) : challenge(),
      revokeClient: revoked,
      tasksFor: () => async () => ({ status: 200, body: {} }),
      stalwartUrl: "http://stalwart",
      version: "1",
    } as unknown as McpDeps);
    const response = await endpoint(
      new Request("http://kontext.test/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${clientId ? "eyJ" : "kontext_k"}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    return { response, removed, revoked };
  };

  it("sperrt ab dem Stichtag einen Schlüssel ohne zweite Stufe und sagt, warum", async () => {
    expect((await ask("neu", null)).response.status).toBe(200);
    await saveDuty(world.db, PAST);
    const { response } = await ask("neu", null);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: expect.stringMatching(/zweite Stufe/) });
    expect((await ask("alt", null)).response.status).toBe(200);
  });

  it("schickt einen OAuth-Agenten zur neuen Zustimmung und behält die Verbindung", async () => {
    await saveDuty(world.db, PAST);
    const { response, removed, revoked } = await ask("neu", "claude");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("x");
    expect(revoked).toHaveBeenCalledWith("anna", "claude");
    expect(removed).not.toHaveBeenCalled();
  });
});

describe("Mitteilungen und Arbeit im Namen der Person", () => {
  it("gehen ab dem Stichtag nur noch über Sitzungen mit zweiter Stufe", async () => {
    const push = createPushStore(world.db, world.gate.open);
    const keys = { p256dh: "p", auth: "a" };
    await push.save({ endpoint: "https://push/alt", keys }, "anna", "alt");
    await push.save({ endpoint: "https://push/neu", keys }, "anna", "neu");
    const snoozes = createSnoozeStore(world.db, world.gate.open);
    const endpoints = async () => (await push.targetsOf(["anna"])).map(({ endpoint }) => endpoint);

    expect(await endpoints()).toEqual(["https://push/alt", "https://push/neu"]);
    expect(await snoozes.sessionsFor("anna")).toEqual([{ sessionId: "neu", userId: "anna" }]);
    await saveDuty(world.db, PAST);
    expect(await endpoints()).toEqual(["https://push/alt"]);
    expect(await push.subscribers()).toEqual([{ memberId: "anna", sessionId: "alt" }]);
    // Die ältere Sitzung mit zweiter Stufe springt ein.
    expect(await snoozes.sessionsFor("anna")).toEqual([{ sessionId: "alt", userId: "anna" }]);
  });
});

describe("Anmelden für Dokumente", () => {
  const STALWART = "http://stalwart.test";
  const ORIGIN = "https://kontext.test";
  const sealer: Sealer = { seal: async (plain) => plain, open: async (sealed) => sealed };

  /** Nimmt jedes Passwort an; das Konto hat keine zweite Stufe. */
  const fakeStalwart = () => {
    const revoked: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const { pathname } = new URL(url);
      if (pathname === "/api/auth") {
        const state = new URLSearchParams(JSON.parse(String(init.body)).query).get("state");
        const location = `https://kontext.invalid/oauth?code=c&state=${state}`;
        return Response.json({ type: "authenticated", location });
      }
      if (pathname === "/auth/token")
        return Response.json({ access_token: "a", refresh_token: "r-neu", expires_in: 3600 });
      if (pathname === "/auth/revoke") {
        revoked.push(new URLSearchParams(String(init.body)).get("token") ?? "");
        return new Response();
      }
      return Response.json({ username: "anna@firma.test" });
    });
    return revoked;
  };

  const signedRequest = async (auth: ReturnType<typeof createAuth>) => {
    const query = new URLSearchParams({
      client_id: "schreibzeug",
      response_type: "code",
      scope: "openid profile email",
      redirect_uri: redirectUriOf(DOCUMENTS),
      state: "s".repeat(32),
      code_challenge: "c".repeat(43),
      code_challenge_method: "S256",
    });
    const response = await auth.handler(
      new Request(`${ORIGIN}/api/auth/oauth2/authorize?${query}`),
    );
    const location = new URL(response.headers.get("location") ?? "", ORIGIN);
    expect(location.pathname).toBe("/login");
    return location.search.slice(1);
  };

  it("gibt ab dem Stichtag ohne zweite Stufe weder einen Code noch eine Sitzung heraus", async () => {
    const revoked = fakeStalwart();
    const env = readEnv({
      BETTER_AUTH_SECRET: "x".repeat(48),
      BETTER_AUTH_URL: ORIGIN,
      STALWART_URL: STALWART,
      SIGN_IN_PER_MINUTE: "1000",
    });
    const auth = createAuth(
      env,
      world.db,
      createGrants(world.db, sealer, STALWART),
      async () => "A",
    );
    await registerClient(world.db, DOCUMENTS);
    const signIn = async () =>
      auth.handler(
        new Request(`${ORIGIN}/api/auth/sign-in/stalwart`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({
            email: "anna@firma.test",
            password: "p",
            oauth_query: await signedRequest(auth),
          }),
        }),
      );
    // Ohne Pflicht geht es direkt nach Dokumente: Der Weg, um den es hier geht, ist echt.
    expect((await (await signIn()).json()).url).toContain("code=");

    await saveDuty(world.db, PAST);
    const refused = await signIn();
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "second-step-required" });
    expect(refused.headers.get("set-cookie") ?? "").not.toContain("session_token=");
    expect(revoked).toEqual(["r-neu"]);
  });
});
