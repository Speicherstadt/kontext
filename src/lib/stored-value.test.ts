import { beforeEach, expect, it } from "vitest";
import { storedValue } from "./stored-value";

const KEY = "kontext.test.value";

beforeEach(() => localStorage.clear());

it("speichert, bevor es benachrichtigt, damit die Wahl auch nach einem Fehler eines Lesers bleibt", () => {
  const value = storedValue(KEY, { parse: (raw) => raw ?? "leer", format: (next) => next });
  value.subscribe(() => {
    throw new Error("Leser");
  });
  expect(() => value.set("neu")).toThrow("Leser");
  expect(localStorage.getItem(KEY)).toBe("neu");
  expect(value.get()).toBe("neu");
});
