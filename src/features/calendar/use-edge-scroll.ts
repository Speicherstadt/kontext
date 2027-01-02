/**
 * Scrollt das Zeitraster mit, solange beim Ziehen die Maus nahe an seinem oberen oder unteren Rand
 * oder darüber hinaus ist (use-grid-drag.ts): je weiter außen, desto schneller. Mit „Bewegung
 * reduzieren“ springt es in ganzen Stunden, statt zu gleiten.
 */
import { type RefObject, useEffect, useRef } from "react";

/**
 * So nahe am Rand beginnt das Scrollen (px). Nicht breiter, weil das Raster anfangs 8 px über dem
 * Beginn des Arbeitstags steht (week-grid.tsx): Ein Termin soll sich dorthin ziehen lassen, ohne
 * dass es losläuft.
 */
const EDGE = 8;
/** Höchstes Tempo, an der Kante und außerhalb (px pro Sekunde), gut fünf Stunden. */
const MAX_SPEED = 300;
/** So weit zieht man vom Druckpunkt zum Rand, bis es scrollt: Zur Seite zieht niemand ganz gerade. */
const SLACK = 4;
/** Mehr Zeit zählt ein Bild nicht, etwa nach einem Hänger: Das Raster soll nicht davonspringen. */
const LONGEST_FRAME = 100;

/** Von wo bis wo die Maus seit dem Drücken war (y). */
export type Reach = { top: number; bottom: number };

/**
 * Tempo beim Scrollen in px pro Sekunde, nach oben negativ. Wer schon am Rand gedrückt hat, scrollt
 * erst, wenn er von dort weiter nach außen zieht; der Rand beginnt dann an der innersten Stelle, an
 * der die Maus seitdem war.
 */
export const edgeSpeed = (
  y: number,
  reach: Reach,
  { top, bottom }: { top: number; bottom: number },
): number => {
  const above = Math.min(top + EDGE, reach.bottom - SLACK) - y;
  const below = y - Math.max(bottom - EDGE, reach.top + SLACK);
  const share = (depth: number) => Math.min(1, depth / EDGE);
  if (below > 0) return share(below) * MAX_SPEED;
  return above > 0 ? -share(above) * MAX_SPEED : 0;
};

/** In so großen Schritten scrollt es (px). */
const stepSize = (hourHeight: number) =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? hourHeight : 1;

/** `speed` fragt je Bild das Tempo ab; ist `active` vorbei oder die Seite verlassen, endet es. */
export const useEdgeScroll = (
  scroller: RefObject<HTMLElement | null>,
  hourHeight: number,
  active: boolean,
  speed: (visible: DOMRect) => number,
) => {
  const frame = useRef(0);
  const current = useRef(speed);
  current.current = speed;

  useEffect(() => {
    if (!active) return;
    /** `rest`: Weg, der noch für keinen ganzen Schritt reichte. */
    const next = (last: number, rest: number) => {
      frame.current = requestAnimationFrame((now) => {
        const grid = scroller.current;
        const pace = grid ? current.current(grid.getBoundingClientRect()) : 0;
        if (!grid || pace === 0) return next(now, 0);
        const way = rest + (pace * Math.min(now - last, LONGEST_FRAME)) / 1000;
        const size = stepSize(hourHeight);
        const step = Math.trunc(way / size) * size;
        if (step !== 0) grid.scrollTop += step;
        next(now, way - step);
      });
    };
    next(performance.now(), 0);
    return () => cancelAnimationFrame(frame.current);
  }, [active, scroller, hourHeight]);
};
