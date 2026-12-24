import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applySession, SESSION_KEY } from "@/auth/session";
import type { Invocation, Session } from "@/jmap/client";
import { SHARED_POLL_MS, useSharedAccounts } from "./use-shared-accounts";

const server = vi.hoisted(() => ({
  request: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => server }));

const FULL = { mail: {}, submission: {} };
const accountsOf = (kinds: Record<string, "own" | "group" | "shared">) =>
  Object.fromEntries(
    Object.entries(kinds).map(([id, kind]) => [
      id,
      {
        name: id,
        isPersonal: kind === "own",
        isReadOnly: false,
        accountCapabilities: kind === "shared" ? { mail: {} } : FULL,
      },
    ]),
  );
const sessionOf = (kinds: Record<string, "own" | "group" | "shared">) =>
  ({ state: Object.keys(kinds).join(), accounts: accountsOf(kinds) }) as unknown as Session;

/** Der Stand auf dem Server; die Tests ändern ihn. */
const states: Record<string, string> = {};
const askedAccounts = () =>
  server.request.mock.calls.map(([calls]) => [
    ...new Set((calls as Invocation[]).map(([, args]) => args.accountId)),
  ]);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const show = (state: DocumentVisibilityState) =>
  act(async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
  });

const open = async (session: Session) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(SESSION_KEY, session);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  const { unmount } = renderHook(() => useSharedAccounts(), { wrapper });
  await pass(0);
  const load = (accountId: string) => queryClient.setQueryData([accountId, "emails"], []);
  const isStale = (accountId: string) =>
    queryClient.getQueryState([accountId, "emails"])?.isInvalidated;
  return { queryClient, unmount, load, isStale };
};

beforeEach(() => {
  vi.useFakeTimers();
  for (const id of Object.keys(states)) delete states[id];
  server.request
    .mockReset()
    .mockImplementation(async (calls: Invocation[]) =>
      calls.map(([method, args, id]) => [
        method,
        { state: states[String(args.accountId)] ?? "1", list: [] },
        id,
      ]),
    );
});
afterEach(() => {
  vi.restoreAllMocks();
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  vi.useRealTimers();
});

describe("useSharedAccounts", () => {
  it("asks nothing without shared accounts, also with a shared mailbox one belongs to", async () => {
    const { unmount } = await open(sessionOf({ max: "own", info: "group" }));
    await pass(10 * SHARED_POLL_MS);
    await show("hidden");
    await pass(SHARED_POLL_MS);
    await show("visible");
    expect(server.request).not.toHaveBeenCalled();
    expect(server.getSession).not.toHaveBeenCalled();
    unmount();
  });

  it("asks only for the shared account and loads it again only when something changed", async () => {
    const { load, isStale, unmount } = await open(
      sessionOf({ max: "own", info: "group", sandra: "shared" }),
    );
    for (const id of ["max", "info", "sandra"]) load(id);
    await pass(SHARED_POLL_MS);
    expect(askedAccounts()).toEqual([["sandra"], ["sandra"]]);
    expect(isStale("sandra")).toBe(false);
    states.sandra = "2";
    await pass(SHARED_POLL_MS);
    expect(["max", "info", "sandra"].map(isStale)).toEqual([false, false, true]);
    unmount();
  });

  it("loads again what was there before the first state was known", async () => {
    server.request.mockRejectedValueOnce(new Error("offline"));
    const { load, isStale, unmount } = await open(sessionOf({ max: "own", sandra: "shared" }));
    load("sandra");
    await pass(SHARED_POLL_MS);
    expect(server.request).toHaveBeenCalledTimes(2);
    expect(isStale("sandra")).toBe(true);
    unmount();
  });

  it("rests while hidden and asks at once on return, but not on every flick of the tab", async () => {
    const { unmount } = await open(sessionOf({ max: "own", sandra: "shared" }));
    await show("hidden");
    await pass(20 * SHARED_POLL_MS);
    expect(server.request).toHaveBeenCalledTimes(1);
    await show("visible");
    expect(server.request).toHaveBeenCalledTimes(2);
    await show("hidden");
    await show("visible");
    expect(server.request).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("waits longer after each failure, at most five minutes, then goes on as before", async () => {
    server.request.mockRejectedValue(new Error("503"));
    const { unmount } = await open(sessionOf({ max: "own", sandra: "shared" }));
    await pass(60 * 60_000);
    // 30 s, 1, 2, 4 Minuten, dann alle 5: in einer Stunde keine 120 Anfragen.
    expect(server.request.mock.calls.length).toBeGreaterThan(10);
    expect(server.request.mock.calls.length).toBeLessThan(18);
    // Auch das Zurückkehren umgeht die Pause nicht.
    const before = server.request.mock.calls.length;
    await show("hidden");
    await show("visible");
    expect(server.request).toHaveBeenCalledTimes(before);
    server.request.mockImplementation(async (calls: Invocation[]) =>
      calls.map(([method, , id]) => [method, { state: "1", list: [] }, id]),
    );
    await pass(5 * 60_000);
    const recovered = server.request.mock.calls.length;
    await pass(2 * SHARED_POLL_MS);
    expect(server.request).toHaveBeenCalledTimes(recovered + 2);
    unmount();
  });

  it("stops for an account that was taken back, goes on for the others", async () => {
    const { queryClient, unmount } = await open(
      sessionOf({ max: "own", sandra: "shared", anna: "shared" }),
    );
    const change = (session: Session) =>
      act(async () => {
        applySession(queryClient, session);
        server.request.mockClear();
        await vi.advanceTimersByTimeAsync(2 * SHARED_POLL_MS);
      });
    await change(sessionOf({ max: "own", anna: "shared" }));
    expect(new Set(askedAccounts().flat())).toEqual(new Set(["anna"]));
    await change(sessionOf({ max: "own" }));
    expect(server.request).not.toHaveBeenCalled();
    unmount();
  });

  // Die neue Sitzung kommt erst nach der Antwort; bis dahin schlüge jedes Laden fehl.
  it("does not load again what was taken back", async () => {
    const { queryClient, unmount } = await open(sessionOf({ max: "own", sandra: "shared" }));
    const queryFn = vi.fn(async () => []);
    const options = {
      queryKey: ["sandra", "emails"],
      queryFn,
      staleTime: Number.POSITIVE_INFINITY,
    };
    const close = new QueryObserver(queryClient, options).subscribe(() => undefined);
    server.request.mockImplementation(async (calls: Invocation[]) =>
      calls.map(([, , id]) => ["error", { type: "accountNotFound" }, id]),
    );
    await pass(SHARED_POLL_MS);
    expect(server.request).toHaveBeenCalledTimes(2);
    expect(queryFn).toHaveBeenCalledTimes(1);
    close();
    unmount();
  });

  it("asks for every kind again once the session changed, with the same accounts", async () => {
    server.request.mockImplementation(async (calls: Invocation[]) =>
      calls.map(([method, , id]) =>
        method.startsWith("Calendar")
          ? [method, { state: "1", list: [] }, id]
          : ["error", { type: "accountNotSupportedByMethod" }, id],
      ),
    );
    const session = sessionOf({ max: "own", sandra: "shared" });
    const { queryClient, unmount } = await open(session);
    const asked = () => server.request.mock.lastCall![0].map(([method]: Invocation) => method);
    await pass(SHARED_POLL_MS);
    expect(asked()).not.toContain("Email/get");
    act(() => applySession(queryClient, { ...session, state: "mail shared too" }));
    await pass(0);
    expect(asked()).toContain("Email/get");
    unmount();
  });

  it("stops retrying for an account that was taken back while the server fails", async () => {
    server.request.mockRejectedValue(new Error("503"));
    const { queryClient, unmount } = await open(sessionOf({ max: "own", sandra: "shared" }));
    await act(async () => {
      applySession(queryClient, sessionOf({ max: "own" }));
      server.request.mockClear();
      await vi.advanceTimersByTimeAsync(20 * SHARED_POLL_MS);
    });
    expect(server.request).not.toHaveBeenCalled();
    unmount();
  });
});
