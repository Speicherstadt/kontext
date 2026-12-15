import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, over, rgb, themeTokens } from "@/lib/contrast";

/**
 * Warning text on its own tint must keep WCAG AA (4.5:1) in both themes: "Extern" in a mail row
 * (external-mark.tsx, message-row-parts.tsx: `text-warn` on `bg-warn/10`, the row plain, hovered
 * or open) and the warning switch of the composer (composer-actions.tsx: `bg-warn/15` on hover).
 */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));

describe("warning text on its tint", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const row of ["bg", "hover", "subtle"]) {
      for (const tint of [0.1, 0.15]) {
        it(`keeps 4.5:1 on bg-warn/${tint * 100} over ${row} (${theme})`, () => {
          const warn = rgb(t.warn!);
          expect(contrast(warn, over(warn, rgb(t[row]!), tint))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});
