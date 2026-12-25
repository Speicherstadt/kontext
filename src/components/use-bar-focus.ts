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
 * Gibt den Fokus dem ersten dieser Ziele, das im sichtbaren Teil der Liste steht. Eine Zeile
 * außerhalb zöge die Liste zu sich, und wer weitergescrollt hat, verlöre seine Stelle.
 */
export const focusFirst = (scroller: HTMLElement | null, targets: string[]) => {
  if (!scroller) return;
  const { top, bottom } = scroller.getBoundingClientRect();
  const inView = (link: HTMLElement) => {
    const box = link.getBoundingClientRect();
    const middle = (box.top + box.bottom) / 2;
    return middle >= top && middle <= bottom;
  };
  targets
    .flatMap((target) => [...scroller.querySelectorAll<HTMLElement>(target)])
    .find(inView)
    ?.focus({ preventScroll: true });
};
