/** Die Bereiche, in die der Fokus springt: „Zum Inhalt springen“ und nach dem Schreiben einer Mail. */

/** Wo eine Seite ihren Inhalt markiert (`data-skip-target`, Mail- und Kontaktliste), sonst <main>. */
export const CONTENT = ["[data-skip-target]", "main"];

/**
 * Fokussiert den ersten sichtbaren Bereich; am Handy sind die der anderen Ansichten verborgen.
 *
 * Den Ring zeigt er nur mit `ring`: Nach dem Tippen in einem Feld hält der Browser jeden Fokus für
 * einen der Tastatur (`:focus-visible`) und rahmte sonst die ganze Ansicht ein, auch am Handy.
 */
export const focusContent = (selectors: string[], { ring = false } = {}): void => {
  const region = selectors
    .flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)])
    .find((el) => el.offsetParent !== null);
  if (!region) return;
  if (!region.hasAttribute("tabindex")) region.tabIndex = -1;
  region.toggleAttribute("data-quiet-focus", !ring);
  region.focus();
};
