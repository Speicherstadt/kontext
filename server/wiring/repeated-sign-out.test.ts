// @vitest-environment node
/** Das Abmelden in Dokumente läuft im Hintergrund noch einmal, wenn Schreibzeug nicht mitmacht. */
import { Hono } from "hono";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "../db";
import { createSchreibzeug } from "../documents/schreibzeug";
import type { SignIn } from "./sign-in";

// Die Tabellen ohne bun:sqlite, das es im Node von Vitest nicht gibt.
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));

const { schema } = await import("../db");
const { endSessionsOf, mountSignIn } = await import("./sign-in");

const ORIGIN = "http://kontext.test";
const SECOND = 1000;
const MINUTE = 60 * SECOND;
/** Wann Schreibzeug gefragt wird, solange es nicht mitmacht: sofort, dann nach 5 s, 30 s, 2, 10 und 30 min. */
const ALL_ATTEMPTS = [
  0,
  5 * SECOND,
  35 * SECOND,
  2 * MINUTE + 35 * SECOND,
  12 * MINUTE + 35 * SECOND,
  42 * MINUTE + 35 * SECOND,
];

const anna = { id: "u1", email: "anna@weber.test", name: "Anna" };
const otherBrowser = () => ({
  id: "s2",
  userAgent: null,
  ipAddress: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  expiresAt: new Date(Date.now() + 60 * MINUTE),
  grantUpdatedAt: null,
});
const max = { id: "u2", email: "max@weber.test", name: "Max" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Kontext mit einer Person, solange `state.known` gilt, und Schreibzeug, das `state.answer` gibt. */
const setup = () => {
  const state = {
    known: true,
    answer: () => Promise.reject<Response>(new TypeError("fetch failed")),
  };
  const start = Date.now();
  const asked: { at: number; request: string; sub: string; valid: boolean }[] = [];
  vi.stubGlobal("fetch", (url: string, { method, headers }: RequestInit) => {
    const token = JSON.parse(
      new Headers(headers).get("authorization")?.slice("Bearer ".length) ?? "",
    );
    asked.push({
      at: Date.now() - start,
      request: `${method} ${url}`,
      sub: token.sub,
      valid: token.exp > Date.now() / 1000,
    });
    return state.answer();
  });
  const documents = createSchreibzeug({
    url: "http://schreibzeug.test",
    issuer: `${ORIGIN}/api/auth`,
    sign: async (payload) => JSON.stringify(payload),
  });
  const rowsOf = (table: unknown) => {
    if (table === schema.user) return state.known ? [anna] : [];
    return table === schema.session ? [{ id: "s2" }] : [];
  };
  const db = {
    select: () => ({
      from: (table: unknown) => ({
        where: async () => rowsOf(table),
        // Die Liste unter „Zugänge“: ein anderer Browser.
        leftJoin: () => ({ where: async () => [otherBrowser()] }),
      }),
    }),
    delete: () => ({ where: async () => {} }),
  } as unknown as Db;
  const grants = { end: async () => {} } as unknown as SignIn["grants"];
  const auth = {
    api: { getSession: async () => ({ session: { id: "s1" }, user: anna }) },
    handler: async () => Response.json({ success: true }),
    options: { baseURL: ORIGIN },
  } as unknown as SignIn["auth"];
  const app = new Hono();
  mountSignIn(app, { db, grants, auth, documents } as SignIn);
  return {
    state,
    asked,
    documents,
    times: () => asked.map(({ at }) => at),
    endSessions: () => endSessionsOf(db, grants, documents)(anna.email),
    signOut: () =>
      app.request("/api/auth/sign-out", { method: "POST", headers: { origin: ORIGIN } }),
    signOutOthers: async () => {
      await app.request("/api/access/sessions", { method: "DELETE" });
      // Die Antwort wartet nicht auf Dokumente: der erste Versuch läuft noch.
      await vi.advanceTimersByTimeAsync(0);
    },
  };
};

const accepted = async () => new Response(null, { status: 204 });
const refused = async () => new Response(null, { status: 503 });

const ways = ["endSessions", "signOut", "signOutOthers"] as const;

it.each(ways)(
  "%s fragt nach einem Fehler mit Abstand wieder, zuletzt nach 30 Minuten",
  async (way) => {
    const found = setup();
    // Fertig, bevor eine Wiederholung an der Reihe ist: Die Uhr steht bis hier.
    await found[way]();
    expect(found.times()).toEqual([0]);
    await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE);
    expect(found.times()).toEqual(ALL_ATTEMPTS);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each(ways)("%s hört auf, sobald Schreibzeug die Sitzungen beendet hat", async (way) => {
  const found = setup();
  found.state.answer = refused;
  await found[way]();
  await vi.advanceTimersByTimeAsync(10 * SECOND);
  found.state.answer = accepted;
  await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE);
  expect(found.times()).toEqual(ALL_ATTEMPTS.slice(0, 3));
});

it.each(ways)("%s fragt nach einem Erfolg nicht noch einmal", async (way) => {
  const found = setup();
  found.state.answer = accepted;
  await found[way]();
  expect(vi.getTimerCount()).toBe(0);
  expect(found.times()).toEqual([0]);
});

it("meint dieselbe Person, auch wenn es sie in Kontext nicht mehr gibt, mit einem gültigen Token", async () => {
  const { state, asked, endSessions } = setup();
  await endSessions();
  state.known = false;
  await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE);
  expect(asked).toHaveLength(ALL_ATTEMPTS.length);
  for (const each of asked) {
    expect(each).toMatchObject({
      request: "DELETE http://schreibzeug.test/api/sessions",
      sub: anna.id,
      valid: true,
    });
  }
});

it("führt je Person eine Reihe, die mit jedem Abmelden neu beginnt", async () => {
  const { times, endSessions, signOut } = setup();
  await Promise.all([endSessions(), signOut(), endSessions()]);
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(3 * SECOND);
  await signOut();
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(5 * SECOND);
  expect(times()).toEqual([0, 0, 0, 3 * SECOND, 8 * SECOND]);
});

it("endet, wenn das nächste Abmelden gelingt", async () => {
  const { state, endSessions, signOut } = setup();
  await signOut();
  state.answer = accepted;
  await endSessions();
  expect(vi.getTimerCount()).toBe(0);
});

it("wiederholt für zwei Personen getrennt", async () => {
  const { state, asked, documents } = setup();
  await Promise.allSettled([documents.endSessions(anna), documents.endSessions(max)]);
  expect(vi.getTimerCount()).toBe(2);
  state.answer = accepted;
  await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE);
  expect(asked.map(({ sub }) => sub)).toEqual([anna.id, max.id, anna.id, max.id]);
});
