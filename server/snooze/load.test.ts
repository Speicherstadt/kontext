// @vitest-environment node
/**
 * Was viele Wiedervorlagen je Minute kosten, die niemand Angemeldetes zurückholen kann (#740): Sie
 * bleiben fällig, bis die Person wieder da ist, und stehen in jedem Durchgang vor allen anderen.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Env } from "../env";
import { memorySnoozeStore } from "./memory-store";
import { createSnoozeWaker } from "./waker";

const MAILS = 50;
const COLLEAGUES = 20;

/** Max vertritt Vera, sieht aber „Wiedervorlage“ nicht; die anderen haben dort gar nichts. */
const setUp = async ({ setFails = false } = {}) => {
  const requests: string[] = [];
  const answer = (method: string, role?: string) => {
    if (method === "Mailbox/query") return { ids: role === "inbox" || setFails ? [role] : [] };
    if (method === "Mailbox/get")
      return { list: [{ role: "inbox", myRights: { mayReadItems: true, mayAddItems: true } }] };
    return { list: setFails ? [{ id: "m0", mailboxIds: { snoozed: true } }] : [] };
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const isSession = url.endsWith("/jmap/session");
    requests.push(isSession ? "session" : "jmap");
    const isMax = new Headers(init.headers).get("authorization") === "Bearer max";
    if (isSession)
      return Response.json({ apiUrl: "https://public/jmap/", accounts: isMax ? { vera: {} } : {} });
    const { methodCalls } = JSON.parse(String(init.body)) as {
      methodCalls: [string, { filter?: { role: string } }, string][];
    };
    return Response.json({
      methodResponses: methodCalls.map(([method, args, id]) =>
        method === "Email/set"
          ? ["error", { type: "serverFail" }, id]
          : [method, answer(method, args.filter?.role), id],
      ),
    });
  });
  const { store } = memorySnoozeStore();
  const until = new Date(Date.now() - 1000).toISOString();
  const emailIds = Array.from({ length: setFails ? 1 : MAILS }, (_, at) => `m${at}`);
  await store.put(
    emailIds.map((emailId) => ({ accountId: "vera", emailId, until, by: "vera" })),
    "u-vera",
  );
  const names = ["max", ...Array.from({ length: COLLEAGUES - 1 }, (_, at) => `k${at}`)];
  const { tick } = createSnoozeWaker({
    env: { STALWART_URL: "http://stalwart" } as Env,
    grants: { accessToken: async (sessionId) => sessionId },
    store: {
      ...store,
      sessionsFor: async () => names.map((name) => ({ sessionId: name, userId: `u-${name}` })),
    },
    notify: async () => undefined,
  });
  return { tick, requests, left: async () => (await store.list("vera")).length };
};

const warn = vi.fn();
beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(warn));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  warn.mockClear();
});

it("fragt jede Anmeldung je Durchgang nur einmal, was sie sieht, nicht für jede Mail", async () => {
  const { tick, requests, left } = await setUp();
  const sessions = () => requests.filter((kind) => kind === "session").length;
  await tick();
  expect(await left()).toBe(MAILS);
  expect(sessions()).toBe(COLLEAGUES);
  await tick();
  expect(sessions()).toBe(2 * COLLEAGUES);
});

it("schreibt nichts ins Log, solange nur die passende Anmeldung fehlt", async () => {
  const { tick, left } = await setUp();
  await tick();
  expect(await left()).toBe(MAILS);
  expect(warn).not.toHaveBeenCalled();
});

it("nennt einen echten Fehler weiter im Log", async () => {
  const { tick } = await setUp({ setFails: true });
  await tick();
  expect(warn).toHaveBeenCalledWith("Wiedervorlage m0: Email/set");
});
