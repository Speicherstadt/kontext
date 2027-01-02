import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, over, rgb, themeTokens } from "@/lib/contrast";
import { type MarkTone, markStyle } from "./mark";

/**
 * Eine Marke (mark.tsx) hält in beiden Themen auf jeder Zeile, auf der sie stehen kann (normal, unter
 * der Maus, markiert, ausgewählt), WCAG AA für ihren Text (4,5:1), und ihre Fläche oder ihr Rahmen
 * hebt sich ab. Die Farben kommen aus den Klassen selbst. Dazu der Warnschalter beim Schreiben
 * (composer-actions.tsx: `bg-warn/15` unter der Maus).
 */
const themes = themeTokens(readFileSync("src/styles.css", "utf8"));
const TONES: MarkTone[] = ["neutral", "accent", "warn", "danger"];

/**
 * Ein ruhiger Unterschied genügt, der Text trägt die Marke; 1 hieße, sie verschwindet wie
 * `bg-subtle` auf `--hover`. Die blaue Tönung dunkel auf `--bg` liegt bei 1,09, dazu der Farbton.
 */
const VISIBLE = 1.05;

const coloursOf = (tone: MarkTone) => {
  const classes = markStyle({ tone });
  const [, surface, alpha] = classes.match(/\bbg-([\w-]+?)(?:\/(\d+))?(?= |$)/)!;
  return {
    surface: surface!,
    alpha: alpha ? Number(alpha) / 100 : 1,
    text: classes.match(/\btext-([a-z][\w-]*)/)![1]!,
    border: classes.match(/\bborder-([a-z][\w-]*)/)?.[1],
  };
};

for (const [theme, t] of Object.entries(themes)) {
  const picked = (alpha: number) => over(rgb(t.accent!), rgb(t.bg!), alpha);
  const rows: [string, ReturnType<typeof rgb>][] = [
    ...["bg", "side", "hover", "subtle", "flag", "flag-strong"].map(
      (name): [string, ReturnType<typeof rgb>] => [name, rgb(t[name]!)],
    ),
    ["accent/8", picked(0.08)],
    ["accent/12", picked(0.12)],
  ];
  describe(`Marken (${theme})`, () => {
    for (const [name, row] of rows) {
      it.each(TONES)(`%s ist auf ${name} lesbar und als Fläche zu sehen`, (tone) => {
        const { surface, alpha, text, border } = coloursOf(tone);
        const ground = over(rgb(t[surface]!), row, alpha);
        expect(contrast(rgb(t[text]!), ground)).toBeGreaterThanOrEqual(4.5);
        const edge = border && border !== "transparent" ? rgb(t[border]!) : ground;
        expect(Math.max(contrast(ground, row), contrast(edge, row))).toBeGreaterThanOrEqual(
          VISIBLE,
        );
      });
    }
    it.each(["bg", "hover", "subtle"])("Warnschalter unter der Maus auf %s", (row) => {
      const warn = rgb(t.warn!);
      expect(contrast(warn, over(warn, rgb(t[row]!), 0.15))).toBeGreaterThanOrEqual(4.5);
    });
  });
}
