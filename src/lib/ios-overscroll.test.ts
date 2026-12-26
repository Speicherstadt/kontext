import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("Zurückfedern der Seite auf iOS", () => {
  // Im Safari-Tab und unter Android lädt dieselbe Geste die Seite neu; dort bleibt sie erlaubt (#783).
  it("ist nur in der installierten App auf iOS aus", () => {
    expect(css).toMatch(
      /@supports \(-webkit-touch-callout: none\) \{\s*@media \(display-mode: standalone\) \{\s*html \{\s*overscroll-behavior-y: none;/,
    );
    expect(css.match(/overscroll-behavior-y: none/g)).toHaveLength(1);
  });
});
