/** Bewegung beim Öffnen (styles.css, `enter-…` und `slide-…`): für Tests, die messen, wo etwas steht. */
import type { Page } from "@playwright/test";

/** Wartet, bis nichts mehr gleitet: Vorher stimmen weder Lage noch Kontrast. */
export const atRest = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every((one) => !(one instanceof CSSAnimation && /^(enter|slide)/.test(one.animationName))),
  );
