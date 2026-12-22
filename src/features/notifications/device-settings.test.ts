import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  markSeen,
  markTasksSeen,
  postponeOffer,
  setDeviceNotifications,
  useDeviceChosen,
  useDeviceNotifications,
  usePostponed,
  useSeen,
} from "./device-settings";

vi.mock("@/pwa/push", () => ({
  pushRegistration: async () => null,
  subscribeToPush: vi.fn(),
  unsubscribeFromPush: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("merkt sich, was beim Öffnen der Glocke zu sehen war", () => {
  const { result } = renderHook(useSeen);
  expect(result.current).toEqual({ at: 0, invitations: [], tasks: [] });
  act(() => markSeen(5, ["i1"], ["t1"]));
  act(() => markTasksSeen(["t1", "t2"]));
  expect(result.current).toEqual({ at: 5, invitations: ["i1"], tasks: ["t1", "t2"] });
  expect(localStorage.getItem("kontext.notifications.seen")).toBe(
    '{"at":5,"invitations":["i1"],"tasks":["t1","t2"]}',
  );
});

it("schaltet Benachrichtigungen je Gerät und liest bei jedem Zugriff", async () => {
  const on = renderHook(useDeviceNotifications);
  const chosen = renderHook(useDeviceChosen);
  expect([on.result.current, chosen.result.current]).toEqual([false, false]);
  await act(() => setDeviceNotifications(true));
  expect([on.result.current, chosen.result.current]).toEqual([true, true]);
  localStorage.setItem("kontext.notifications.device", "off");
  on.rerender();
  expect(on.result.current).toBe(false);
});

it("zählt, wie oft ein Angebot verschoben wurde", () => {
  const { result } = renderHook(usePostponed);
  act(() => postponeOffer("push", { times: 1, at: 1 }, 9));
  expect(result.current).toEqual({ install: { times: 0, at: 0 }, push: { times: 2, at: 9 } });
});

it("bleibt ohne Speicher beim Standard", () => {
  const refuse = () => {
    throw new DOMException("denied", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
  const { result } = renderHook(useSeen);
  act(() => markSeen(5, ["i1"], []));
  expect(result.current.at).toBe(0);
});
