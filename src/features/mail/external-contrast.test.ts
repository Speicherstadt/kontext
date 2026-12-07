import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, over, rgb, themesOf } from "@/lib/contrast";

/**
 * The mark „Extern“ (external-mark.tsx) and the globe on an external recipient chip
 * (mail-core/recipient-field.tsx) keep WCAG AA in both themes: `warn-ink` on `bg-warn/10`, over
 * the page and over a hovered or highlighted row (`bg-hover`), 4.5:1.
 */
const themes = themesOf(readFileSync("src/styles.css", "utf8"));

describe("external mark contrast", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const surface of ["bg", "hover"]) {
      it(`keeps 4.5:1 for the mark on ${surface} (${theme})`, () => {
        const tint = over(rgb(t.warn!), rgb(t[surface]!), 0.1);
        expect(contrast(rgb(t["warn-ink"]!), tint)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
