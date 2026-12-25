import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORY_COLORS, COLOR_STYLES } from "@/lib/categories";
import { contrast, over, rgb, themeTokens } from "@/lib/contrast";

/**
 * Eine markierte Zeile ist getönt (message-row.tsx: `bg-flag`, offen, ausgewählt oder unter der Maus
 * `bg-flag-strong`). Darauf bleiben Text, Nebentext, „Extern“ (`text-warn` auf `bg-warn/10`, `/15`),
 * die roten Warnungen (`text-danger` auf `bg-danger/10`) und die blauen Hinweise wie „Aus Mail“
 * (`text-accent-ink` auf `bg-accent/10`), „Verschlüsselt“ (`text-accent-ink`), Suchtreffer (`text-fg`
 * auf `bg-warn/25`) und die Kategorien in beiden Themen bei WCAG AA (4.5:1), die Flagge
 * (`text-flag-ink`) bei 3:1 (WCAG 1.4.11), auch in der Werkzeugleiste und den Menüs auf `bg`.
 */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));

describe("Kategorien auf einer Mailzeile", () => {
  for (const [theme, t] of Object.entries(themes)) {
    const picked = (alpha: number) => over(rgb(t.accent!), rgb(t.bg!), alpha);
    const grounds: [string, ReturnType<typeof rgb>][] = [
      ...["bg", "hover", "subtle", "flag", "flag-strong"].map(
        (name): [string, ReturnType<typeof rgb>] => [name, rgb(t[name]!)],
      ),
      ["accent/8", picked(0.08)],
      ["accent/12", picked(0.12)],
    ];
    for (const [ground, row] of grounds) {
      it.each(CATEGORY_COLORS)(`%s hält 4.5:1 auf ${ground} (${theme})`, (color) => {
        const { chip } = COLOR_STYLES[color];
        const [, tint, alpha] = chip.match(/bg-([\w-]+)\/(\d+)/)!;
        const text = chip.match(/text-(\S+)/)![1]!;
        const back = over(rgb(t[tint!]!), row, Number(alpha) / 100);
        expect(contrast(rgb(t[text]!), back)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe("Die Palette", () => {
  // Auch die Farben ohne Kategorie, etwa Pink für Bilder in den Anhängen.
  for (const [theme, t] of Object.entries(themes)) {
    const hues = Object.keys(t).filter((name) => /^hue-[a-z]+$/.test(name));
    for (const ground of ["bg", "side", "hover", "subtle"]) {
      it.each(hues)(`%s-ink hält 4.5:1 auf der Tönung über ${ground} (${theme})`, (hue) => {
        const back = over(rgb(t[hue]!), rgb(t[ground]!), 0.12);
        expect(contrast(rgb(t[`${hue}-ink`]!), back)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe("Mir zugewiesen", () => {
  it.each(Object.entries(themes))("hält 4.5:1 für weißen Text auf dem Abzeichen (%s)", (_, t) => {
    expect(contrast(rgb("#ffffff"), rgb(t["mine-fill"]!))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Die Flagge", () => {
  for (const [theme, t] of Object.entries(themes)) {
    for (const ground of ["flag", "flag-strong", "bg", "hover"]) {
      it(`hält 3:1 auf ${ground} (${theme})`, () => {
        expect(contrast(rgb(t["flag-ink"]!), rgb(t[ground]!))).toBeGreaterThanOrEqual(3);
      });
    }
  }
});

describe("Text auf einer markierten oder ausgewählten Zeile", () => {
  for (const [theme, t] of Object.entries(themes)) {
    // Ausgewählt: `bg-accent/8`, offen oder unter der Maus `bg-accent/12`; /15 wäre für Nebentext zu viel.
    const grounds: [string, ReturnType<typeof rgb>][] = [
      ["flag", rgb(t.flag!)],
      ["flag-strong", rgb(t["flag-strong"]!)],
      ["accent/8", over(rgb(t.accent!), rgb(t.bg!), 0.08)],
      ["accent/12", over(rgb(t.accent!), rgb(t.bg!), 0.12)],
    ];
    for (const [ground, row] of grounds) {
      const cases: [string, ReturnType<typeof rgb>, ReturnType<typeof rgb>][] = [
        ["fg", rgb(t.fg!), row],
        ["muted", rgb(t.muted!), row],
        ["warn on warn/10", rgb(t.warn!), over(rgb(t.warn!), row, 0.1)],
        ["warn on warn/15", rgb(t.warn!), over(rgb(t.warn!), row, 0.15)],
        ["danger on danger/10", rgb(t.danger!), over(rgb(t.danger!), row, 0.1)],
        ["accent-ink", rgb(t["accent-ink"]!), row],
        ["fg on warn/25", rgb(t.fg!), over(rgb(t.warn!), row, 0.25)],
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
