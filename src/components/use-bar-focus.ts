import { useEffectEvent, useLayoutEffect, useRef } from "react";

/**
 * Hält den Tastaturfokus, wenn die Auswahlleiste über einer Liste kommt oder geht (Mail,
 * Kontakte); sonst fiele er an den Seitenanfang. Kommt sie über „Auswählen“, ist noch nichts
 * gewählt (`none`) und der Knopf weg: Der Fokus geht auf ihr erstes Kästchen, „Alle auswählen“.
 * Geht sie mit dem Fokus darin, gibt `onLeave` ihn an die Liste.
 */
export const useBarFocus = (none: boolean, onLeave: () => void) => {
  const bar = useRef<HTMLDivElement>(null);
  const start = useEffectEvent(() => {
    if (none) bar.current?.querySelector("input")?.focus({ preventScroll: true });
  });
  const leave = useEffectEvent(onLeave);
  useLayoutEffect(() => {
    const node = bar.current;
    start();
    // Läuft, bevor React die Leiste aus der Seite nimmt: Der Fokus steht noch darin.
    return () => {
      if (node?.contains(document.activeElement)) leave();
    };
  }, []);
  return bar;
};

/**
 * Gibt den Fokus dem ersten dieser Ziele, das im sichtbaren Teil der Liste steht, notfalls einem
 * angeschnittenen. Eine Zeile außerhalb zöge die Liste zu sich, und wer weitergescrollt hat,
 * verlöre seine Stelle. Am Handy scrollt nicht die Liste, sondern der Rahmen (`frame`) um sie samt
 * Kopf (#604); sichtbar ist, was in beiden liegt, ohne den Teil, den die stehende Leiste verdeckt: So
 * viel hält der Rahmen als `scroll-padding` frei.
 */
export const focusFirst = (
  list: HTMLElement | null,
  targets: string[],
  frame: HTMLElement | null = list,
) => {
  if (!list || !frame) return;
  const [inner, outer] = [list.getBoundingClientRect(), frame.getBoundingClientRect()];
  const covered = Number.parseFloat(getComputedStyle(frame).scrollPaddingTop) || 0;
  const view = {
    top: Math.max(inner.top, outer.top + covered),
    bottom: Math.min(inner.bottom, outer.bottom),
  };
  const boxes = targets
    .flatMap((target) => [...list.querySelectorAll<HTMLElement>(target)])
    .map((link) => ({ link, box: link.getBoundingClientRect() }));
  const found =
    boxes.find(({ box }) => {
      const middle = (box.top + box.bottom) / 2;
      return middle >= view.top && middle <= view.bottom;
    }) ?? boxes.find(({ box }) => box.bottom > view.top && box.top < view.bottom);
  found?.link.focus({ preventScroll: true });
};
