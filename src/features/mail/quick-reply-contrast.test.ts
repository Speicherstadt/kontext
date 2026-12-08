import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, rgb, themeTokens } from "@/lib/contrast";

/**
 * Die Schnellantwort nennt bei einer Absender-Warnung die Adresse in `text-danger` auf dem
 * Hintergrund der Ansicht, unter der Maus auf `bg-hover` (reply-buttons.tsx `QuickReply`): WCAG AA
 * (4.5:1) in beiden Themen.
 */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));

describe("Adresse in Warnfarbe auf der Schnellantwort", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const ground of ["bg", "hover"]) {
      it(`hält 4.5:1 auf ${ground} (${theme})`, () => {
        expect(contrast(rgb(t.danger!), rgb(t[ground]!))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
