import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, over, rgb, themeTokens } from "@/lib/contrast";

/**
 * The ink in a chat bubble (message-text.tsx) must keep WCAG AA (4.5:1) on both bubbles in both
 * themes: links in `accent-ink`, mentions of others in `accent-ink` on `bg-accent/10`, the
 * "edited" note in `muted`, the line under a suspicious link in `danger`.
 */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));

describe("chat bubble contrast", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const bubble of ["bubble", "bubble-own"]) {
      const behind = rgb(t[bubble]!);
      it(`keeps 4.5:1 for links, mentions and the edited note on ${bubble} (${theme})`, () => {
        expect(contrast(rgb(t["accent-ink"]!), behind)).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(rgb(t["accent-ink"]!), over(rgb(t.accent!), behind, 0.1)),
        ).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rgb(t.muted!), behind)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rgb(t.danger!), behind)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
