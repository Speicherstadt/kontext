import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { themeTokens } from "@/lib/contrast";
import { CALENDAR_COLORS, calendarChanges } from "./calendar-colors";

describe("calendarChanges", () => {
  const shown = { name: "Baustellen", color: "#2563eb" };

  it("sends nothing when nothing changed", () => {
    expect(calendarChanges(shown, "Baustellen", "#2563eb")).toEqual({});
  });

  it("sends only the new name", () => {
    expect(calendarChanges(shown, "Montage", "#2563eb")).toEqual({ name: "Montage" });
  });

  it("sends only the new colour", () => {
    expect(calendarChanges(shown, "Baustellen", "#dc2626")).toEqual({ color: "#dc2626" });
  });

  it("keeps no colour stored when none was picked", () => {
    expect(calendarChanges(shown, "Montage", undefined)).toEqual({ name: "Montage" });
  });
});

describe("CALENDAR_COLORS", () => {
  it("are CSS hex colours, as Calendar/set takes them", () => {
    for (const { color } of CALENDAR_COLORS) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("sind die Farben der gemeinsamen Palette aus styles.css", () => {
    const { light, dark } = themeTokens(readFileSync("src/styles.css", "utf8"));
    const hues = ["blue", "green", "orange", "violet", "red", "teal", "pink"];
    const chosen = CALENDAR_COLORS.map(({ color }) => color);
    expect(chosen).toEqual(hues.map((hue) => light[`hue-${hue}`]));
    expect(chosen).toEqual(hues.map((hue) => dark[`hue-${hue}`]));
  });
});
