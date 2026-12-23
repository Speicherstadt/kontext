/** Die Breite eines Elements in px, vor dem ersten Zeichnen gemessen und bei jeder Änderung neu. */
import { type RefObject, useLayoutEffect, useState } from "react";

export const useWidth = (ref: RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};

/** Ein rem in px; größer, wenn im Browser eine größere Schrift eingestellt ist. */
export const rootFontSize = (): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
