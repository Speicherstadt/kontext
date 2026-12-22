/** Die Einstellungen der Mails je Gerät: send-settings, swipe-settings, thread-view. */
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setUndoSeconds, useUndoSeconds } from "./send-settings";
import { setThreadView, useThreadView } from "./thread-view";

const refuse = () => {
  throw new DOMException("denied", "SecurityError");
};

const refuseStorage = () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
};

const onServer = (use: () => unknown) =>
  renderToString(createElement(() => JSON.stringify(use()))).replaceAll("&quot;", '"');

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Zeit für „Rückgängig“", () => {
  const KEY = "kontext.mail.undo";

  it("liest bei jedem Zugriff aus dem Speicher", () => {
    const { result, rerender } = renderHook(useUndoSeconds);
    expect(result.current).toBe(10);
    localStorage.setItem(KEY, "0");
    rerender();
    expect(result.current).toBe(0);
  });

  it.each([
    ["30", 30],
    ["30.0", 30],
    ["", 0],
    ["7", 10],
    ["bald", 10],
  ])("liest „%s“ als %i Sekunden", (stored, seconds) => {
    localStorage.setItem(KEY, stored);
    expect(renderHook(useUndoSeconds).result.current).toBe(seconds);
  });

  it("speichert die Zahl und sagt sie den Lesern", () => {
    const { result } = renderHook(useUndoSeconds);
    act(() => setUndoSeconds(20));
    expect(localStorage.getItem(KEY)).toBe("20");
    expect(result.current).toBe(20);
  });

  it("bleibt ohne Speicher beim Standard, auch nach einer Wahl", () => {
    refuseStorage();
    const { result } = renderHook(useUndoSeconds);
    act(() => setUndoSeconds(30));
    expect(result.current).toBe(10);
  });

  it("gibt auf dem Server den Standard", () => {
    localStorage.setItem(KEY, "30");
    expect(onServer(useUndoSeconds)).toBe("10");
  });
});

describe("Mails nach Unterhaltung", () => {
  const KEY = "kontext.mail.threads";

  it("liest bei jedem Zugriff aus dem Speicher, nur „on“ gilt", () => {
    const { result, rerender } = renderHook(useThreadView);
    expect(result.current).toBe(false);
    localStorage.setItem(KEY, "on");
    rerender();
    expect(result.current).toBe(true);
    localStorage.setItem(KEY, "true");
    rerender();
    expect(result.current).toBe(false);
  });

  it("speichert „on“ und „off“ und sagt es den Lesern", () => {
    const { result } = renderHook(useThreadView);
    act(() => setThreadView(true));
    expect(localStorage.getItem(KEY)).toBe("on");
    expect(result.current).toBe(true);
    act(() => setThreadView(false));
    expect(localStorage.getItem(KEY)).toBe("off");
    expect(result.current).toBe(false);
  });

  it("bleibt ohne Speicher beim Standard, auch nach einer Wahl", () => {
    refuseStorage();
    const { result } = renderHook(useThreadView);
    act(() => setThreadView(true));
    expect(result.current).toBe(false);
  });

  it("gibt auf dem Server den Standard", () => {
    localStorage.setItem(KEY, "on");
    expect(onServer(useThreadView)).toBe("false");
  });
});

describe("Wischen", () => {
  const KEY = "kontext.mail.swipe";
  const load = async () => {
    vi.resetModules();
    return import("./swipe-settings");
  };

  it("liest die Wahl beim Laden und gibt immer dasselbe Objekt", async () => {
    localStorage.setItem(KEY, '{"left":"delete","right":"quatsch"}');
    const { useSwipeSettings } = await load();
    localStorage.setItem(KEY, '{"left":"flag"}');
    const { result, rerender } = renderHook(useSwipeSettings);
    const first = result.current;
    expect(first).toEqual({ left: "delete", right: "read" });
    rerender();
    expect(result.current).toBe(first);
  });

  it("speichert die Wahl als JSON und sagt sie den Lesern", async () => {
    const { setSwipeSettings, useSwipeSettings } = await load();
    const { result } = renderHook(useSwipeSettings);
    const chosen = { left: "flag", right: "none" } as const;
    act(() => setSwipeSettings(chosen));
    expect(localStorage.getItem(KEY)).toBe('{"left":"flag","right":"none"}');
    expect(result.current).toBe(chosen);
  });

  it("behält die Wahl ohne Speicher bis zum Neuladen", async () => {
    refuseStorage();
    const { setSwipeSettings, useSwipeSettings } = await load();
    const { result } = renderHook(useSwipeSettings);
    expect(result.current).toEqual({ left: "archive", right: "read" });
    act(() => setSwipeSettings({ left: "none", right: "none" }));
    expect(result.current).toEqual({ left: "none", right: "none" });
  });

  it("gibt auf dem Server den Standard", async () => {
    localStorage.setItem(KEY, '{"left":"flag","right":"none"}');
    const { useSwipeSettings } = await load();
    expect(onServer(useSwipeSettings)).toBe('{"left":"archive","right":"read"}');
  });
});
