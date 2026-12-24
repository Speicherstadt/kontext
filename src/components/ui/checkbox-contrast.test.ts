import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, over, rgb, themeTokens } from "@/lib/contrast";

/** Eine leere Checkbox erkennt man nur an ihrem Rahmen: Er hält 3:1 (WCAG 1.4.11, #705). */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));
const [, token, alpha = "100"] = readFileSync("src/components/ui/checkbox.tsx", "utf8").match(
  /\bborder border-([a-z]+)(?:\/(\d+))?/,
)!;

describe("Der Rahmen der leeren Checkbox", () => {
  for (const [theme, t] of Object.entries(themes)) {
    it.each(["bg", "side", "hover", "subtle", "flag", "flag-strong"])(
      `hält 3:1 auf %s (${theme})`,
      (ground) => {
        const back = rgb(t[ground]!);
        const border = over(rgb(t[token!]!), back, Number(alpha) / 100);
        expect(contrast(border, back)).toBeGreaterThanOrEqual(3);
      },
    );
  }
});
