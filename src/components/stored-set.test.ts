import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storedSet } from "./stored-set";

const KEY = "kontext.test.set";
const refuse = () => {
  throw new DOMException("denied", "SecurityError");
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("storedSet", () => {
  it("liest beim Anlegen, behält nur Texte und dieselbe Menge", () => {
    localStorage.setItem(KEY, '["a",1,"b"]');
    const { useSet } = storedSet(KEY);
    localStorage.setItem(KEY, '["c"]');
    const { result, rerender } = renderHook(useSet);
    const first = result.current;
    expect([...first]).toEqual(["a", "b"]);
    rerender();
    expect(result.current).toBe(first);
  });

  it.each(["{kaputt", '{"a":1}', "null"])("beginnt mit %s leer", (stored) => {
    localStorage.setItem(KEY, stored);
    expect(renderHook(storedSet(KEY).useSet).result.current.size).toBe(0);
  });

  it("speichert als Liste und gibt nach jeder Änderung eine neue Menge", () => {
    const { set, useSet } = storedSet(KEY);
    const { result } = renderHook(useSet);
    const before = result.current;
    act(() => set("a", true));
    act(() => set("b", true));
    expect(localStorage.getItem(KEY)).toBe('["a","b"]');
    act(() => set("a", false));
    expect(localStorage.getItem(KEY)).toBe('["b"]');
    expect([...result.current]).toEqual(["b"]);
    expect(before.size).toBe(0);
  });

  it("behält die Wahl ohne Speicher bis zum Neuladen", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    const { set, useSet } = storedSet(KEY);
    const { result } = renderHook(useSet);
    act(() => set("a", true));
    expect([...result.current]).toEqual(["a"]);
  });
});
