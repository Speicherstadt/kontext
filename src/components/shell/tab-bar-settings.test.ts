import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "kontext.tabbar";

/** Lädt den Baustein frisch, wie nach einem Neuladen der Seite. */
const load = async () => {
  vi.resetModules();
  return import("./tab-bar-settings");
};

const refuse = () => {
  throw new DOMException("denied", "SecurityError");
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Wahl der Tab-Leiste", () => {
  it("liest die gespeicherte Liste beim Laden und behält nur Texte", async () => {
    localStorage.setItem(KEY, '["/mail",7,"/chat"]');
    const { useTabChoice } = await load();
    localStorage.setItem(KEY, '["/tasks"]');
    const { result, rerender } = renderHook(useTabChoice);
    const first = result.current;
    expect(first).toEqual(["/mail", "/chat"]);
    rerender();
    expect(result.current).toBe(first);
  });

  it.each([null, "{kaputt", '{"a":1}', "null"])("gilt mit %s als Standard", async (stored) => {
    if (stored !== null) localStorage.setItem(KEY, stored);
    const { useTabChoice } = await load();
    expect(renderHook(useTabChoice).result.current).toBeNull();
  });

  it("speichert die Wahl als JSON, sagt sie jedem Leser und löscht sie mit null", async () => {
    const { setTabChoice, useTabChoice } = await load();
    const one = renderHook(useTabChoice);
    const two = renderHook(useTabChoice);
    const chosen = ["/mail", "/chat"];
    act(() => setTabChoice(chosen));
    chosen.push("/tasks");
    expect(localStorage.getItem(KEY)).toBe('["/mail","/chat"]');
    expect(one.result.current).toEqual(["/mail", "/chat"]);
    expect(two.result.current).toBe(one.result.current);
    act(() => setTabChoice(null));
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(one.result.current).toBeNull();
  });

  it("behält die Wahl ohne Speicher bis zum Neuladen", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse);
    const { setTabChoice, useTabChoice } = await load();
    const { result } = renderHook(useTabChoice);
    act(() => setTabChoice(["/chat"]));
    expect(result.current).toEqual(["/chat"]);
    act(() => setTabChoice(null));
    expect(result.current).toBeNull();
  });

  it("gibt auf dem Server den Standard", async () => {
    localStorage.setItem(KEY, '["/chat"]');
    const { useTabChoice } = await load();
    expect(renderToString(createElement(() => String(useTabChoice())))).toBe("null");
  });
});
