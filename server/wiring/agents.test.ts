// @vitest-environment node
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db";
import type { Env } from "../env";
import type { SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const { schema } = await import("../db");
const { createAiAccess, mountAgents } = await import("./agents");

const env = {
  STALWART_URL: "http://stalwart.test",
  BETTER_AUTH_URL: "http://kontext.test",
  BETTER_AUTH_SECRET: "ein-geheimnis-nur-fuer-diesen-test-1234",
} as Env;

const KEYS = [
  { id: "k1", userId: "u1", sessionId: "s1", clientId: null },
  { id: "k2", userId: "u2", sessionId: "s2", clientId: "claude" },
];

/** Zwei verbundene Agenten verschiedener Personen; `done` hält fest, was endet. */
const setup = () => {
  const done: string[] = [];
  const names = new Map<unknown, string>([
    [schema.session, "Sitzung"],
    [schema.oauthConsent, "Zustimmung"],
    [schema.oauthRefreshToken, "Refresh-Token"],
  ]);
  const db = {
    select: () => ({
      from: (table: unknown) => {
        const rows = Promise.resolve(table === schema.mcpKey ? KEYS : []);
        return Object.assign(rows, { where: () => rows });
      },
    }),
    delete: (table: unknown) => ({
      where: async () => void (names.has(table) && done.push(names.get(table)!)),
    }),
  } as unknown as Db;
  const handler = vi.fn(async () => Response.json({ resource: "x" }));
  const signIn = {
    db,
    grants: { end: async (id: string) => void done.push(`Token ${id}`) },
    auth: { handler, api: { getSession: async () => null } },
  } as unknown as SignIn;
  const mount = async (more: Partial<Env>) => {
    const all = { ...env, ...more };
    const app = new Hono();
    const ai = await createAiAccess(all, signIn);
    await mountAgents(app, { env: all, signIn, ai, taskNotices: {} } as unknown as Parameters<
      typeof mountAgents
    >[1]);
    return { app, ai };
  };
  return { mount, done, handler };
};

const ENDED = ["Refresh-Token", "Sitzung", "Sitzung", "Token s1", "Token s2", "Zustimmung"];
const DISCOVERY = "/.well-known/oauth-protected-resource/mcp";

describe("KI-Agenten abschalten", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("trennt die Agenten aller Personen, mit Zustimmung und Token", async () => {
    const { mount, done } = setup();
    const { ai } = await mount({});
    expect(done).toEqual([]);
    await ai.endAgents();
    expect(done.sort()).toEqual(ENDED);
  });

  it("in der Umgebung trennt beim Start und lässt niemanden mehr herein", async () => {
    const { mount, done, handler } = setup();
    const { app } = await mount({ AGENTS_ENABLED: false });
    await vi.waitFor(() => expect(done.sort()).toEqual(ENDED));
    expect((await app.request("/mcp", { method: "POST" })).status).toBe(403);
    expect((await app.request(DISCOVERY)).status).toBe(404);
    expect(handler).not.toHaveBeenCalled();
  });

  it("betrifft ohne Einstellung nichts", async () => {
    const { mount, handler } = setup();
    const { app } = await mount({});
    expect((await app.request(DISCOVERY)).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });
});
