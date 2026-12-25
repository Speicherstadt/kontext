import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, rgb, themeTokens } from "./contrast";
import { FACE_COLORS, faceColor } from "./face-color";

describe("faceColor", () => {
  it("gibt demselben Namen dieselbe Farbe, egal wie er geschrieben ist", () => {
    expect(faceColor(" jörg  WEBER ")).toBe(faceColor("Jörg Weber"));
    expect(faceColor("Jo\u0308rg Weber")).toBe(faceColor("J\u00f6rg Weber"));
  });

  it("nutzt alle Farben, keine viel öfter als die anderen", () => {
    const names = Array.from({ length: 800 }, (_, i) => `Person ${i}`);
    for (const color of FACE_COLORS) {
      const count = names.filter((name) => faceColor(name) === color).length;
      expect(count).toBeGreaterThan(50);
      expect(count).toBeLessThan(200);
    }
  });

  it("gibt ohne Namen keine Farbe", () => {
    expect(faceColor("  ")).toBeUndefined();
  });
});

describe("Initialen auf ihrer Farbe", () => {
  for (const [theme, tokens] of Object.entries(
    themeTokens(readFileSync("src/styles.css", "utf8")),
  )) {
    it.each(FACE_COLORS)(`%s hält 4.5:1 (${theme})`, (classes) => {
      const [, ground, ink] = classes.match(/^bg-(\S+) text-(\S+)$/)!;
      expect(contrast(rgb(tokens[ink!]!), rgb(tokens[ground!]!))).toBeGreaterThanOrEqual(4.5);
    });
  }
});
