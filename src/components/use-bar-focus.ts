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
 * Der sichtbare Teil der Liste. Am Handy scrollt ein Rahmen samt Kopf (`data-list-scroller`): Dort
 * ist die Liste höher als das Bild, und so viel wie `scroll-padding` verdeckt oben die Auswahlleiste.
 */
const shownPart = (list: HTMLElement) => {
  const { top, bottom } = list.getBoundingClientRect();
  const frame = list.closest("[data-list-scroller]");
  if (!frame) return { top, bottom };
  const box = frame.getBoundingClientRect();
  const covered = Number.parseFloat(getComputedStyle(frame).scrollPaddingTop) || 0;
  return { top: Math.max(top, box.top + covered), bottom: Math.min(bottom, box.bottom) };
};

/**
 * Gibt den Fokus dem ersten dieser Ziele, das im sichtbaren Teil der Liste steht, notfalls einem
 * angeschnittenen. Eine Zeile außerhalb zöge die Liste zu sich, und wer weitergescrollt hat,
 * verlöre seine Stelle.
 */
export const focusFirst = (list: HTMLElement | null, targets: string[]) => {
  if (!list) return;
  const view = shownPart(list);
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
