/**
 * Eine Werkzeugleiste als ein einziger Tab-Stopp (WAI-ARIA APG, Toolbar Pattern:
 * https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/): ← und → gehen von Knopf zu Knopf, Pos1 und
 * Ende an die Ränder, und Tab kehrt zum zuletzt benutzten zurück. Die Knöpfe kommen aus
 * verschiedenen Komponenten; darum setzt die Leiste ihr `tabIndex` am Element.
 */
import { type FocusEvent, type KeyboardEvent, useCallback, useRef } from "react";

const buttonsIn = (bar: HTMLElement) => [
  ...bar.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
];

/** Nur `current` ist mit Tab erreichbar; ohne ihn (oder wenn er weg ist) der erste. */
const makeOneStop = (bar: HTMLElement, current: Element | null) => {
  const buttons = buttonsIn(bar);
  const stop = buttons.find((button) => button === current) ?? buttons[0];
  for (const button of buttons) button.tabIndex = button === stop ? 0 : -1;
};

/** Wohin die Taste führt, am Rand herum; null, wenn sie keine der Leiste ist. */
const targetIndex = (key: string, index: number, count: number): number | null => {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  return key === "End" ? count - 1 : null;
};

/** Die Eigenschaften für das Element mit role="toolbar". */
export const useToolbarKeys = () => {
  const current = useRef<Element | null>(null);
  const ref = useCallback((bar: HTMLElement | null) => {
    if (!bar) return;
    makeOneStop(bar, current.current);
    // Knöpfe, die später dazukommen, wären sonst eigene Stopps.
    const observer = new MutationObserver(() => makeOneStop(bar, current.current));
    observer.observe(bar, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const button = buttonsIn(event.currentTarget).find((b) => b === event.target);
    if (!button) return;
    current.current = button;
    makeOneStop(event.currentTarget, button);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    // Ein offenes Menü liegt in einem Portal, seine Tasten kommen trotzdem hier vorbei: index -1.
    const buttons = buttonsIn(event.currentTarget);
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    const target = index < 0 ? null : targetIndex(event.key, index, buttons.length);
    if (target === null) return;
    event.preventDefault();
    buttons[target]?.focus();
  };
  return { ref, onFocus, onKeyDown };
};
