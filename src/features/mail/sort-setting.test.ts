import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "kontext.mail.sort";

const load = async () => {
  vi.resetModules();
  return import("./sort-setting");
};

const refuse = () => {
  throw new DOMException("denied", "SecurityError");
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Sortierung der Mails", () => {
  it("liest die Wahl beim Laden, nicht später", async () => {
    localStorage.setItem(KEY, "size");
    const { useMailSort } = await load();
    localStorage.setItem(KEY, "from");
    expect(renderHook(useMailSort).result.current).toBe("size");
  });

  it("nimmt für einen unbekannten Wert den Standard", async () => {
    localStorage.setItem(KEY, "colour");
    const { useMailSort } = await load();
    expect(renderHook(useMailSort).result.current).toBe("newest");
  });

  it("speichert die Wahl als Wort und sagt sie den Lesern", async () => {
    const { setMailSort, useMailSort } = await load();
    const { result } = renderHook(useMailSort);
    act(() => setMailSort("unread"));
    expect(result.current).toBe("unread");
    expect(localStorage.getItem(KEY)).toBe("unread");
    act(() => setMailSort("newest"));
    expect(localStorage.getItem(KEY)).toBe("newest");
  });

  it("behält die Wahl ohne Speicher bis zum Neuladen", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    const { setMailSort, useMailSort } = await load();
    const { result } = renderHook(useMailSort);
    expect(result.current).toBe("newest");
    act(() => setMailSort("size"));
    expect(result.current).toBe("size");
  });

  it("gibt auf dem Server den Standard", async () => {
    localStorage.setItem(KEY, "size");
    const { useMailSort } = await load();
    expect(renderToString(createElement(() => useMailSort()))).toBe("newest");
  });
});
