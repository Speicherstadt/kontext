import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY } from "@/lib/theme";

/** Die Einstellung des Geräts zum Umschalten. */
const device = { dark: false, listeners: new Set<() => void>() };

const load = async () => {
  vi.resetModules();
  return import("./use-theme");
};

const refuse = () => {
  throw new DOMException("denied", "SecurityError");
};

beforeEach(() => {
  localStorage.clear();
  device.dark = false;
  device.listeners.clear();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return device.dark;
    },
    addEventListener: (_type: string, listener: () => void) => device.listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => device.listeners.delete(listener),
  }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useTheme", () => {
  it("liest die Wahl beim Laden, nicht später", async () => {
    localStorage.setItem(THEME_KEY, "dark");
    const { useTheme } = await load();
    localStorage.setItem(THEME_KEY, "light");
    expect(renderHook(useTheme).result.current).toEqual({ choice: "dark", theme: "dark" });
  });

  it("speichert die Wahl und löscht sie mit „system“", async () => {
    const { setThemeChoice, useTheme } = await load();
    const { result } = renderHook(useTheme);
    act(() => setThemeChoice("dark"));
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(result.current).toEqual({ choice: "dark", theme: "dark" });
    act(() => setThemeChoice("system"));
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(result.current).toEqual({ choice: "system", theme: "light" });
  });

  it("folgt dem Gerät und hört nach dem Abbau nicht mehr zu", async () => {
    const { setThemeChoice, useTheme } = await load();
    const { result, unmount } = renderHook(useTheme);
    act(() => {
      device.dark = true;
      for (const listener of device.listeners) listener();
    });
    expect(result.current).toEqual({ choice: "system", theme: "dark" });
    unmount();
    expect(device.listeners.size).toBe(0);
    // Jeder angemeldete Leser fragt beim Benachrichtigen das Gerät; nach dem Abbau darf keiner mehr.
    const asked = vi.spyOn(window, "matchMedia");
    setThemeChoice("light");
    expect(asked).not.toHaveBeenCalled();
  });

  it("behält die Wahl ohne Speicher bis zum Neuladen", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse);
    const { setThemeChoice, useTheme } = await load();
    const { result } = renderHook(useTheme);
    expect(result.current.choice).toBe("system");
    act(() => setThemeChoice("dark"));
    expect(result.current.choice).toBe("dark");
    act(() => setThemeChoice("system"));
    expect(result.current.choice).toBe("system");
  });
});
