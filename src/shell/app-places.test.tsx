import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppTarget, useRememberPlaces } from "./app-places";

const router = vi.hoisted(() => ({
  location: { pathname: "/start", search: {} as Record<string, unknown> },
}));
vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "a" }));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) => select(router),
}));

afterEach(cleanup);

const visit = (pathname: string, search: Record<string, unknown> = {}) => {
  router.location = { pathname, search };
  renderHook(() => useRememberPlaces());
};
const target = (app: string) => renderHook(() => useAppTarget()).result.current(app);

describe("Wohin die Navigation führt", () => {
  it("in eine noch nicht besuchte App zu ihrer Standardansicht", () => {
    visit("/start");
    expect(target("/tasks")).toEqual({ to: "/tasks", search: {}, state: {} });
  });

  it("zurück an die letzte Stelle jeder App", () => {
    visit("/mail/a/f1", { email: "m1" });
    visit("/calendar", { view: "month" });
    visit("/start");
    const state = { restored: true };
    expect(target("/mail")).toEqual({ to: "/mail/a/f1", search: { email: "m1" }, state });
    expect(target("/calendar")).toEqual({ to: "/calendar", search: { view: "month" }, state });
  });

  it("in der App, in der man ist, zur Standardansicht, die dann gilt", () => {
    visit("/chat", { channel: "c1" });
    expect(target("/chat")).toEqual({
      to: "/chat",
      search: {},
      state: { startView: true },
      replace: false,
    });
    visit("/chat");
    visit("/start");
    expect(target("/chat").search).toEqual({});
  });

  it("in der Standardansicht ohne zweiten Eintrag im Verlauf", () => {
    visit("/calendar", { view: undefined });
    expect(target("/calendar").replace).toBe(true);
    visit("/calendar", { view: "month" });
    expect(target("/calendar").replace).toBe(false);
  });
});
