import { describe, expect, it } from "vitest";
import { loadedRange, shownDays, type View } from "./shown-days";

/** Erster Tag, letzter Tag, Anzahl. Der 14. Oktober 2026 ist ein Mittwoch. */
const span = (days: string[]) => [days[0], days.at(-1), days.length];

describe("shownDays", () => {
  it.each<[View, string, string, number]>([
    ["day", "2026-10-14", "2026-10-14", 1],
    ["week", "2026-10-12", "2026-10-18", 7],
    ["workweek", "2026-10-12", "2026-10-16", 5],
    ["month", "2026-09-28", "2026-11-08", 42],
    ["agenda", "2026-10-14", "2026-11-12", 30],
  ])("%s zeigt %s bis %s", (view, first, last, count) => {
    expect(span(shownDays(view, "2026-10-14"))).toEqual([first, last, count]);
  });

  it("lässt in der Arbeitswoche auch einen gewählten Samstag weg", () => {
    expect(span(shownDays("workweek", "2026-10-17"))).toEqual(["2026-10-12", "2026-10-16", 5]);
  });
});

describe("loadedRange", () => {
  it.each<[View, string, string]>([
    ["day", "2026-10-12", "2026-10-18"],
    ["week", "2026-10-12", "2026-10-18"],
    ["workweek", "2026-10-12", "2026-10-18"],
    ["month", "2026-09-28", "2026-11-08"],
    ["agenda", "2026-10-14", "2026-11-12"],
  ])("%s lädt %s bis %s", (view, from, to) => {
    expect(loadedRange(view, "2026-10-14")).toEqual({ from, to });
  });
});
