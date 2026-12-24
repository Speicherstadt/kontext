import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import { joiningSortOrder, mergeOrder, placeBeside, sameOrder, sortOrders, step } from "./reorder";

const box = (id: string, sortOrder: number) => ({ id, name: id, sortOrder }) as Mailbox;

describe("placeBeside", () => {
  it("setzt einen Eintrag vor oder hinter einen anderen, in beide Richtungen", () => {
    expect(placeBeside(["a", "b", "c", "d"], "d", "b", "before")).toEqual(["a", "d", "b", "c"]);
    expect(placeBeside(["a", "b", "c", "d"], "a", "c", "after")).toEqual(["b", "c", "a", "d"]);
  });

  it("lässt die Liste, wenn ein Eintrag auf sich selbst fällt", () => {
    expect(placeBeside(["a", "b"], "a", "a", "after")).toEqual(["a", "b"]);
  });
});

describe("step", () => {
  it("rückt einen Platz weiter und endet am Rand", () => {
    expect(step(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(step(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(step(["a", "b", "c"], "a", -1)).toBeUndefined();
    expect(step(["a", "b", "c"], "c", 1)).toBeUndefined();
    expect(step(["a", "b"], "x", 1)).toBeUndefined();
  });
});

describe("sameOrder", () => {
  it("vergleicht Einträge und Reihenfolge", () => {
    expect(sameOrder(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameOrder(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameOrder(["a"], ["a", "b"])).toBe(false);
  });
});

describe("sortOrders", () => {
  it("nummeriert beim ersten Mal alle, danach nur, was sich ändert", () => {
    expect(sortOrders([box("b", 0), box("a", 0)])).toEqual({ b: 1, a: 2 });
    expect(sortOrders([box("a", 1), box("c", 3), box("b", 2)])).toEqual({ c: 2, b: 3 });
  });
});

describe("joiningSortOrder", () => {
  it("hängt hinten an, wo von Hand sortiert ist, sonst entscheidet der Name", () => {
    expect(joiningSortOrder([])).toBe(0);
    expect(joiningSortOrder([box("a", 0), box("b", 0)])).toBe(0);
    expect(joiningSortOrder([box("a", 2), box("b", 1)])).toBe(3);
    // Nur einer der Sortierten ist noch da.
    expect(joiningSortOrder([box("a", 1)])).toBe(2);
    // Mehr nimmt Stalwart nicht an.
    expect(joiningSortOrder([box("a", 2 ** 31 - 1)])).toBe(2 ** 31 - 1);
  });
});

describe("mergeOrder", () => {
  it("lässt, was gerade nicht zu sehen ist, an seinem Platz", () => {
    expect(mergeOrder(["a", "weg", "b"], ["b", "a"])).toEqual(["b", "weg", "a"]);
    expect(mergeOrder([], ["b", "a"])).toEqual(["b", "a"]);
    expect(mergeOrder(["weg", "a"], ["b", "a"])).toEqual(["weg", "b", "a"]);
  });
});
