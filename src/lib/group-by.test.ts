import { describe, expect, it } from "vitest";
import { groupBy } from "./group-by";

describe("groupBy", () => {
  it("keeps the order of the keys and of the items", () => {
    const groups = groupBy(["Birne", "Apfel", "Banane", "Ananas"], (word) => word[0]);
    expect([...groups]).toEqual([
      ["B", ["Birne", "Banane"]],
      ["A", ["Apfel", "Ananas"]],
    ]);
  });

  it("is empty without items", () => {
    expect(groupBy([], String).size).toBe(0);
  });

  it("takes names of Object.prototype as ordinary keys", () => {
    expect(groupBy(["constructor", "__proto__"], (key) => key).get("__proto__")).toEqual([
      "__proto__",
    ]);
  });
});
