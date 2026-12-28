import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Mit erzwungenen Farben verschwände ein Farbpunkt ohne `COLOR_DOT` (color-choice.ts, #752). */
it("jeder Farbpunkt einer Kategorie behält seine Farbe", () => {
  const dots = globSync("src/**/*.tsx").flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => /COLOR_STYLES\[.+\]\.dot/.test(line))
      .map((line) => ({ file, line: line.trim() })),
  );
  expect(dots.length).toBeGreaterThan(0);
  expect(dots.filter(({ line }) => !line.includes("COLOR_DOT"))).toEqual([]);
});
