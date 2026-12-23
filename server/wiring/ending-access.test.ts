// @vitest-environment node
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db";
import type { Env } from "../env";
import type { SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const { schema } = await import("../db");
const { createConnections } = await import("../mcp/connections");
const { createAiAccess, mountAgents } = await import("./agents");
const { mountSignIn } = await import("./sign-in");
const { mountDav } = await import("./tasks");

const LIMIT_MS = 10_000;
const NEVER_MS = 2 ** 30;

const anna = { id: "u1", email: "anna@weber.test", name: "Anna" };
const env = {
  STALWART_URL: "http://stalwart.test",
  BETTER_AUTH_URL: "http://kontext.test",
  BETTER_AUTH_SECRET: "ein-geheimnis-nur-fuer-diesen-test-1234",
  RULE_TASK_TICK_MS: NEVER_MS,
} as Env;

const at = new Date();
const browser = (id: string) => ({
  id,
  userAgent: null,
  ipAddress: null,
  createdAt: at,
  updatedAt: at,
  expiresAt: new Date(at.getTime() + NEVER_MS),
  grantUpdatedAt: null,
});

/** Eine Datenbank, die je Tabelle feste Zeilen gibt und in `done` festhält, was gelöscht wird. */
const databaseOf = (rows: Map<unknown, unknown[]>, done: string[]) =>
  ({
    select: () => ({
      from: (table: unknown) => {
        const found = Promise.resolve(rows.get(table) ?? []);
        const query = Object.assign(found, { where: () => query, leftJoin: () => query });
        return query;
      },
    }),
    delete: (table: unknown) => ({
      where: async () => {
        if (table === schema.session) done.push("Sitzung gelöscht");
      },
    }),
    insert: () => ({ values: async () => undefined }),
  }) as unknown as Db;

type End = (sessionId: string) => Promise<void>;

const setup = (end: End, rows: [unknown, unknown[]][]) => {
  const done: string[] = [];
  const signIn = {
    db: databaseOf(new Map(rows), done),
    grants: {
      end: (sessionId: string) => {
        done.push(`Token ${sessionId}`);
        return end(sessionId);
      },
    },
    auth: {
      api: { getSession: async () => ({ session: { id: "s1" }, user: anna }) },
      options: { baseURL: env.BETTER_AUTH_URL },
    },
    documents: null,
  } as unknown as SignIn;
  return { app: new Hono(), signIn, done };
};

/** Jeder Zugang mit der Anfrage, die ihn beendet. */
const accesses: [string, string, (end: End) => Promise<{ app: Hono; done: string[] }>][] = [
  [
    "ein anderer Browser",
    "/api/access/sessions/s2",
    async (end) => {
      const { app, signIn, done } = setup(end, [[schema.session, [browser("s2")]]]);
      mountSignIn(app, signIn);
      return { app, done };
    },
  ],
  [
    "ein App-Passwort",
    "/api/app-passwords/p1",
    async (end) => {
      const { app, signIn, done } = setup(end, [
        [schema.appPassword, [{ id: "p1", sessionId: "s2" }]],
      ]);
      mountDav(app, {
        env,
        db: signIn.db,
        grants: signIn.grants,
        signIn: { userOf: async () => anna },
      } as unknown as Parameters<typeof mountDav>[1]);
      return { app, done };
    },
  ],
  [
    "ein Agent",
    "/api/mcp-keys/k1",
    async (end) => {
      const { app, signIn, done } = setup(end, [
        [schema.mcpKey, [{ id: "k1", sessionId: "s2", clientId: null }]],
      ]);
      const ai = await createAiAccess(env, signIn);
      await mountAgents(app, { env, signIn, taskNotices: {}, ai } as unknown as Parameters<
        typeof mountAgents
      >[1]);
      return { app, done };
    },
  ],
];

const silent = () => new Promise<void>(() => {});
const SLOW_MS = 9_000;
const slow = () => new Promise<void>((resolve) => setTimeout(resolve, SLOW_MS));

describe("Einen Zugang beenden", () => {
  const warn = vi.spyOn(console, "warn");
  beforeEach(() => {
    warn.mockReset().mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(accesses)("%s endet, wenn Stalwart den Token beendet", async (_, path, mount) => {
    const { app, done } = await mount(async () => {});
    expect((await app.request(path, { method: "DELETE" })).status).toBe(200);
    expect(done).toEqual(["Token s2", "Sitzung gelöscht"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(accesses)("%s endet, wenn der Token nicht zu lesen ist", async (_, path, mount) => {
    const { app, done } = await mount(async () => {
      throw new Error("nicht zu lesen");
    });
    // Ein Fehler der Route käme als 500 an und stünde als Fehler in der Ausgabe.
    app.onError((error, c) => c.text(error.message, 500));
    expect((await app.request(path, { method: "DELETE" })).status).toBe(200);
    expect(done).toEqual(["Token s2", "Sitzung gelöscht"]);
    expect(warn).toHaveBeenCalledWith("Token einer beendeten Sitzung: nicht zu lesen");
  });

  it.each(accesses)(
    "%s endet nach 10 Sekunden, wenn Stalwart nicht antwortet",
    async (_, path, mount) => {
      const { app, done } = await mount(silent);
      vi.useFakeTimers();
      const answer = app.request(path, { method: "DELETE" });
      await vi.advanceTimersByTimeAsync(LIMIT_MS);
      expect(done).toEqual(["Token s2", "Sitzung gelöscht"]);
      expect((await answer).status).toBe(200);
      expect(warn).toHaveBeenCalledWith("Token einer beendeten Sitzung: Stalwart antwortet nicht.");
    },
  );

  it.each(accesses)("%s wartet auf Stalwart, solange die Zeit reicht", async (_, path, mount) => {
    const { app, done } = await mount(slow);
    vi.useFakeTimers();
    const answer = app.request(path, { method: "DELETE" });
    await vi.advanceTimersByTimeAsync(SLOW_MS - 1);
    expect(done).toEqual(["Token s2"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toEqual(["Token s2", "Sitzung gelöscht"]);
    expect((await answer).status).toBe(200);
    expect(warn).not.toHaveBeenCalled();
  });

  it("alle anderen Browser enden zusammen nach 10 Sekunden", async () => {
    const { app, signIn, done } = setup(silent, [[schema.session, [browser("s2"), browser("s3")]]]);
    mountSignIn(app, signIn);
    vi.useFakeTimers();
    const answer = app.request("/api/access/sessions", { method: "DELETE" });
    await vi.advanceTimersByTimeAsync(LIMIT_MS);
    expect(done).toEqual(["Token s2", "Token s3", "Sitzung gelöscht"]);
    expect(await (await answer).json()).toEqual({ ended: 2 });
  });

  it("eine neue Zustimmung beendet alle alten Verbindungen des Agenten zugleich", async () => {
    const done: string[] = [];
    const old = ["s2", "s3"].map((sessionId) => ({ id: sessionId, sessionId }));
    const connections = createConnections(
      databaseOf(new Map([[schema.mcpKey, old]]), done),
      undefined,
      async (sessionId) => {
        done.push(`Token ${sessionId}`);
        await Promise.resolve();
      },
    );
    await connections.createOAuth("u1", "s4", "Claude", "claude", ["read"]);
    expect(done).toEqual(["Token s2", "Token s3", "Sitzung gelöscht", "Sitzung gelöscht"]);
  });
});
