import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, over, rgb, themeTokens } from "@/lib/contrast";

/**
 * Eine markierte Zeile ist getönt (message-row.tsx: `bg-flag`, offen, ausgewählt oder unter der Maus
 * `bg-flag-strong`). Darauf bleiben Text, Nebentext, „Extern“ (`text-warn` auf `bg-warn/10`, `/15`),
 * die roten Warnungen (`text-danger` auf `bg-danger/10`) und die blauen Hinweise wie „Aus Mail“
 * (`text-accent-ink` auf `bg-accent/10`) in beiden Themen bei WCAG AA (4.5:1), die Flagge
 * (`text-flag-ink`) bei 3:1 (WCAG 1.4.11), auch in der Werkzeugleiste und den Menüs auf `bg`.
 */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));

describe("Die Flagge", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const ground of ["flag", "flag-strong", "bg", "hover"]) {
      it(`hält 3:1 auf ${ground} (${theme})`, () => {
        expect(contrast(rgb(t["flag-ink"]!), rgb(t[ground]!))).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

describe("Text auf einer markierten Zeile", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const ground of ["flag", "flag-strong"]) {
      const row = rgb(t[ground]!);
      const cases: [string, ReturnType<typeof rgb>, ReturnType<typeof rgb>][] = [
        ["fg", rgb(t.fg!), row],
        ["muted", rgb(t.muted!), row],
        ["warn on warn/10", rgb(t.warn!), over(rgb(t.warn!), row, 0.1)],
        ["warn on warn/15", rgb(t.warn!), over(rgb(t.warn!), row, 0.15)],
        ["danger on danger/10", rgb(t.danger!), over(rgb(t.danger!), row, 0.1)],
        ["accent-ink on accent/10", rgb(t["accent-ink"]!), over(rgb(t.accent!), row, 0.1)],
      ];
      for (const [name, text, back] of cases) {
        it(`${name} hält 4.5:1 auf ${ground} (${theme})`, () => {
          expect(contrast(text, back)).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});
