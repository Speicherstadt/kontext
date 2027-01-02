// @vitest-environment node
/** Fällt ein Gerät weg, ohne dass es selbst etwas tut, erfahren es die anderen trotzdem. */
import { Hono } from "hono";
import { afterEach, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { createPushStore } from "../push/store";
import { generateVapidKeys } from "../push/webpush";
import { addSession, testDatabase } from "../test-database";
import type { CompanyDeps } from "./company";

const world = vi.hoisted(() => ({ endSessions: async (_email: string) => undefined as void }));
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
}));
vi.mock("../company/routes", async (original) => ({
  ...(await original<object>()),
  createCompanyRoutes: (deps: { endSessions: typeof world.endSessions }) => {
    world.endSessions = deps.endSessions;
    return new Hono();
  },
}));

const { mountCompany } = await import("./company");
const { mountPush } = await import("./push");

const env = {
  STALWART_URL: "http://stalwart.test",
  BETTER_AUTH_URL: "http://kontext.test",
  BETTER_AUTH_SECRET: "ein-geheimnis-nur-fuer-diesen-test-1234",
  DATABASE_PATH: "/nirgends/kontext.db",
} as Env;

afterEach(() => vi.unstubAllGlobals());

it("wenn die Verwaltung die Sitzungen einer Person beendet", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
  const { sqlite, db } = testDatabase();
  addSession(sqlite, { id: "s1", user: "max" });
  const { email } = sqlite.prepare("SELECT email FROM user").get() as { email: string };
  const sessionsEnded = vi.fn();
  const signIn = {
    db,
    grants: { end: async () => undefined },
    documents: null,
    auth: {},
    ssoStore: {},
  };
  await mountCompany(new Hono(), {
    env,
    adminKey: "key",
    signIn,
    sessionsEnded,
    chatPruner: { tick: async () => undefined },
  } as unknown as CompanyDeps);
  await world.endSessions(email);
  expect(sqlite.prepare("SELECT * FROM session").all()).toEqual([]);
  expect(sessionsEnded).toHaveBeenCalledTimes(1);
});

it("wenn der Push-Dienst den Browser nicht mehr kennt", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 410 }));
  const { sqlite, db } = testDatabase();
  addSession(sqlite, { id: "s1", user: "max" });
  const keys = { p256dh: (await generateVapidKeys()).publicKey, auth: "a".repeat(22) };
  await createPushStore(db).save({ endpoint: "https://push.test/max", keys }, "max", "s1");
  const changed = vi.fn();
  const pusher = await mountPush(new Hono(), {
    env,
    db,
    changed,
    grants: { accessToken: async () => null },
    gate: { open: async (rows: unknown) => rows },
    infoOf: async () => null,
  } as unknown as Parameters<typeof mountPush>[1]);
  await pusher.notify(["max"], { title: "Hallo", body: "", url: "/", tag: "t" });
  expect(sqlite.prepare("SELECT * FROM push_subscriptions").all()).toEqual([]);
  expect(changed).toHaveBeenCalledTimes(1);
});
