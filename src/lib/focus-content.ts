/** The regions of a page the focus can go to: "Zum Inhalt springen", and after a mail is written. */

/** Where a page marks its content (`data-skip-target`, the mail and contact lists), else its <main>. */
export const CONTENT = ["[data-skip-target]", "main"];

/** Focuses the first of `selectors` in sight; a phone hides the regions of its other screens. */
export const focusContent = (selectors: string[]): void => {
  const region = selectors
    .flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)])
    .find((el) => el.offsetParent !== null);
  if (!region) return;
  if (!region.hasAttribute("tabindex")) region.tabIndex = -1;
  region.focus();
};
