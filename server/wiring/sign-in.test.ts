// @vitest-environment node
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db";
import type { Person, Schreibzeug } from "../documents/schreibzeug";
import type { SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const { schema } = await import("../db");
const { createAuth, DISABLED_PATHS } = await import("../auth");
const { readEnv } = await import("../env");
const { endSessionsOf, mountSignIn } = await import("./sign-in");

const APP = "https://kontext.firma.test";
const OWN = { origin: APP, "sec-fetch-site": "same-origin" };

const anna = { id: "u1", email: "anna@weber.test", name: "Anna" };
const LIMIT_MS = 20;

/** Anna mit zwei Sitzungen; `end` steht für das Ende eines Tokens bei Stalwart. */
const setup = (end: (sessionId: string) => Promise<void>, documentsFail = false) => {
  const done: string[] = [];
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: async () => (table === schema.user ? [anna] : [{ id: "s1" }, { id: "s2" }]),
      }),
    }),
    delete: () => ({
      where: async () => {
        done.push("Sitzungen gelöscht");
      },
    }),
  } as unknown as Db;
  const grants = {
    end: async (sessionId: string) => {
      done.push(`Token ${sessionId}`);
      await end(sessionId);
    },
  } as SignIn["grants"];
  const documents = {
    endSessions: async ({ email }: Person) => {
      done.push(`Dokumente ${email}`);
      if (documentsFail) throw new Error("nicht erreichbar");
    },
  } as unknown as Schreibzeug;
  return { db, grants, documents, done };
};

const ALL = ["Token s1", "Token s2", "Sitzungen gelöscht", "Dokumente anna@weber.test"];

const cases: [string, () => Promise<void>][] = [
  ["wenn Stalwart die Token beendet", async () => {}],
  [
    "wenn ein Token nicht zu lesen ist",
    async () => {
      throw new Error("nicht zu lesen");
    },
  ],
  ["wenn Stalwart nicht antwortet", () => new Promise(() => {})],
];

describe("Sitzungen beenden", () => {
  it.each(cases)("löscht alle, %s", async (_, end) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, grants, documents, done } = setup(end);
    await endSessionsOf(db, grants, documents, LIMIT_MS)(anna.email);
    expect(done).toEqual(ALL);
    warn.mockRestore();
  });

  it("wartet auf alle Token zusammen nur einmal das Zeitlimit ab", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { db, grants, documents, done } = setup(() => new Promise(() => {}));
      const ending = endSessionsOf(db, grants, documents, LIMIT_MS)(anna.email);
      await vi.advanceTimersByTimeAsync(LIMIT_MS);
      expect(done).toEqual(ALL);
      await ending;
    } finally {
      warn.mockRestore();
      vi.useRealTimers();
    }
  });

  it("sagt danach Bescheid, auch wenn Dokumente nicht zu erreichen ist", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, grants, documents, done } = setup(async () => {}, true);
    await endSessionsOf(db, grants, documents, LIMIT_MS, () => done.push("Gesagt"))(anna.email);
    expect(done).toEqual([...ALL.slice(0, 3), "Gesagt", ...ALL.slice(3)]);
    warn.mockRestore();
  });

  it("gelingt auch, wenn Dokumente nicht zu erreichen ist", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, grants, documents, done } = setup(async () => {}, true);
    await endSessionsOf(db, grants, documents, LIMIT_MS)(anna.email);
    expect(done).toEqual(ALL);
    expect(warn).toHaveBeenCalledWith("Dokumente: Abmelden von anna@weber.test: nicht erreichbar");
    warn.mockRestore();
  });

  it.each(cases)("meldet beim Abmelden ab, %s", async (_, end) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { db, grants, documents, done } = setup(end);
    const auth = {
      api: { getSession: async () => ({ session: { id: "s1" }, user: anna }) },
      options: { baseURL: APP },
      handler: async () => {
        done.push("abgemeldet");
        return Response.json({ success: true });
      },
    } as unknown as SignIn["auth"];
    const app = new Hono();
    mountSignIn(app, { db, grants, auth, documents } as SignIn, LIMIT_MS);
    const response = await app.request("/api/auth/sign-out", { method: "POST", headers: OWN });
    expect(response.status).toBe(200);
    expect(done).toEqual(["Token s1", "Dokumente anna@weber.test", "abgemeldet"]);
    warn.mockRestore();
  });
});

const getSession = vi.fn();
const handler = vi.fn();
const end = vi.fn();
const endSessions = vi.fn();

const app = new Hono();
mountSignIn(app, {
  db: {},
  grants: { end },
  auth: { api: { getSession }, handler, options: { baseURL: APP } },
  documents: { endSessions },
} as unknown as SignIn);

const signOut = (headers: Record<string, string>, body: unknown = {}, path = "sign-out") =>
  app.request(`${APP}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "session=x", ...headers },
    body: JSON.stringify(body),
  });

describe("POST /api/auth/sign-out", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getSession.mockResolvedValue({
      session: { id: "s1" },
      user: { id: "u1", email: "anna@firma.test", name: "Anna" },
    });
    handler.mockImplementation(async () => Response.json({ success: true }));
    endSessions.mockResolvedValue(undefined);
  });

  it("beendet die Sitzung samt Zugang zum Mailserver und Dokumente", async () => {
    expect((await signOut(OWN)).status).toBe(200);
    expect(end).toHaveBeenCalledWith("s1");
    expect(endSessions).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledOnce();
  });

  it.each([
    ["einer Schwesterdomain", { origin: "https://www.firma.test", "sec-fetch-site": "same-site" }],
    ["einer fremden Seite", { origin: "https://andere.test", "sec-fetch-site": "cross-site" }],
    ["einer Seite ohne Fetch Metadata", { origin: "https://www.firma.test" }],
    ["einer Seite ohne Namen", { origin: "null" }],
    ["unbekannter Herkunft", {}],
  ])("tut nichts bei einer Anfrage %s", async (_name, headers) => {
    for (const path of ["sign-out", "sign%2Dout"]) {
      expect((await signOut(headers as Record<string, string>, {}, path)).status).toBe(403);
    }
    expect(end).not.toHaveBeenCalled();
    expect(endSessions).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("beendet beim Nachholen nur die Sitzung, die gemeint war", async () => {
    const other = await signOut(OWN, { session: "s0" });
    expect(other.status).toBe(200);
    expect(other.headers.has("clear-site-data")).toBe(false);
    expect(end).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
    expect((await signOut(OWN, { session: "s1" })).status).toBe(200);
    expect(end).toHaveBeenCalledWith("s1");
    expect(handler).toHaveBeenCalledOnce();
  });

  it("lässt beim Nachholen das Cookie, denn es kann inzwischen das einer neuen Anmeldung sein", async () => {
    handler.mockImplementation(
      async () => new Response("{}", { headers: { "set-cookie": "session=; Max-Age=0" } }),
    );
    expect((await signOut(OWN, { session: "s1" })).headers.has("set-cookie")).toBe(false);
    expect((await signOut(OWN)).headers.has("set-cookie")).toBe(true);
  });

  it("gelingt beim Nachholen auch, wenn die Sitzung schon beendet ist", async () => {
    getSession.mockResolvedValue(null);
    expect((await signOut(OWN, { session: "s1" })).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });

  it("leert den Cache des Browsers, wenn das Abmelden gelungen ist", async () => {
    expect((await signOut(OWN)).headers.get("clear-site-data")).toBe('"cache"');
    handler.mockImplementation(async () => Response.json({}, { status: 429 }));
    expect((await signOut(OWN)).headers.has("clear-site-data")).toBe(false);
  });
});

describe("GET /api/auth/.well-known/openid-configuration", () => {
  it("nennt Dokumente nur Adressen, die es gibt", async () => {
    const env = readEnv({ BETTER_AUTH_SECRET: "x".repeat(48), BETTER_AUTH_URL: APP });
    const auth = createAuth(env, {} as Db, {} as SignIn["grants"], async () => "");
    const app = new Hono();
    mountSignIn(app, { db: {}, grants: {}, auth, documents: {} } as unknown as SignIn);
    const response = await app.request(`${APP}/api/auth/.well-known/openid-configuration`);
    expect(response.headers.get("content-type")).toContain("application/json");
    const named = Object.values((await response.json()) as Record<string, unknown>);
    expect(named).toContain(`${APP}/api/auth/oauth2/authorize`);
    expect(named).toContain(`${APP}/api/auth/oauth2/token`);
    for (const path of DISABLED_PATHS) expect(named).not.toContain(`${APP}/api/auth${path}`);
  });
});
