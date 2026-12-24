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

/** In den Kontakten stehen leere Kästchen blasser neben den Bildern, aber nicht unter 3:1. */
const faded = readFileSync("src/features/contacts/contact-row.tsx", "utf8").match(
  /!boxShown &&\s+"opacity-(\d+)/,
)!;

describe("Der Rahmen des blassen Kästchens in der Kontaktliste", () => {
  for (const [theme, t] of Object.entries(themes)) {
    it.each(["side", "bg"])(`hält 3:1 auf %s (${theme})`, (ground) => {
      const back = rgb(t[ground]!);
      const border = over(rgb(t[token!]!), back, Number(faded[1]) / 100);
      expect(contrast(border, back)).toBeGreaterThanOrEqual(3);
    });
  }
});
