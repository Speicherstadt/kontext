// @vitest-environment node
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Db } from "../db";
import type { Person, Schreibzeug } from "../documents/schreibzeug";
import type { SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const { schema } = await import("../db");
const { endSessionsOf, mountSignIn } = await import("./sign-in");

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
      handler: async () => {
        done.push("abgemeldet");
        return Response.json({ success: true });
      },
    } as unknown as SignIn["auth"];
    const app = new Hono();
    mountSignIn(app, { db, grants, auth, documents } as SignIn, LIMIT_MS);
    const response = await app.request("/api/auth/sign-out", { method: "POST" });
    expect(response.status).toBe(200);
    expect(done).toEqual(["Token s1", "Dokumente anna@weber.test", "abgemeldet"]);
    warn.mockRestore();
  });
});
