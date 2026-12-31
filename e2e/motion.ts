/** Bewegung beim Öffnen (styles.css, `enter-…`): für Tests, die messen, wo etwas steht. */
import type { Page } from "@playwright/test";

/** Wartet, bis nichts mehr hereingleitet: Vorher stimmen weder Lage noch Kontrast. */
export const atRest = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every((one) => !(one instanceof CSSAnimation && one.animationName.startsWith("enter"))),
  );
