import { describe, expect, it } from "vitest";
import { lookup } from "./lookup";

describe("lookup", () => {
  const table: Record<string, number> = { rot: 1, null: 0 };

  it("gibt den Eintrag unter einem eigenen Schlüssel, auch einen leeren", () => {
    expect(lookup(table, "rot")).toBe(1);
    expect(lookup(table, "null")).toBe(0);
  });

  it("kennt nur die eigenen Schlüssel der Tabelle", () => {
    for (const key of ["blau", "constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"])
      expect(lookup(table, key)).toBeUndefined();
  });

  it("findet einen Eintrag, der wie etwas Geerbtes heißt", () => {
    const parsed = JSON.parse('{"__proto__":2,"constructor":3}') as Record<string, number>;
    expect(lookup(parsed, "__proto__")).toBe(2);
    expect(lookup(parsed, "constructor")).toBe(3);
  });
});
