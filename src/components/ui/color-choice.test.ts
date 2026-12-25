import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, rgb, themeTokens } from "@/lib/contrast";
import { CHOSEN_COLOR } from "./color-choice";

/** Welche Farbe gewählt ist, zeigt nur der Ring: Er hält 3:1 (WCAG 1.4.11, #752). */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));
const token = CHOSEN_COLOR.match(/\bring-([a-z]+)/)![1]!;

describe("Der Ring um die gewählte Farbe", () => {
  for (const [theme, t] of Object.entries(themes)) {
    it.each(["bg", "hover"])(`hält 3:1 auf %s (${theme})`, (ground) => {
      expect(contrast(rgb(t[token]!), rgb(t[ground]!))).toBeGreaterThanOrEqual(3);
    });
  }
});
