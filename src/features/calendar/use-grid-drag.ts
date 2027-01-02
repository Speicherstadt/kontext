/**
 * Ziehen mit der Maus im Zeitraster, gemeinsam für das Aufziehen eines neuen Zeitraums
 * (use-drag-create.tsx) und das Verschieben und Längenändern eines Termins (use-drag.ts): Es beginnt
 * nach einer kleinen Schwelle, und der Klick beim Loslassen öffnet nichts. Escape oder ein Abbruch
 * durch den Browser (`pointercancel`) verwerfen es, ein Wechsel in ein anderes Fenster auch: Dort
 * kann das Loslassen verloren gehen. Am Rand scrollt das Raster mit (use-edge-scroll.ts), und der
 * Zeiger gilt auf der ganzen Seite. Die Aufrufer beginnen nur mit der Maus; Touch und Stift
 * scrollen das Raster.
 */
import {
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { edgeSpeed, type Reach, useEdgeScroll } from "./use-edge-scroll";

/** Wie weit die Maus sich bewegen muss, bis ein Ziehen beginnt (px). */
const THRESHOLD = 4;

/** Ein Zeitraum an einem Tag, in Minuten seit Mitternacht. */
export type Slot = {
  day: string;
  top: number;
  height: number;
};

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

type Point = { x: number; y: number };

type Options<Press extends Point, S extends Slot> = {
  hourHeight: number;
  /** Der Zeitraum für die Maus an diesem Punkt; `previous` fehlt bei der ersten Bewegung. */
  slotAt: (press: Press, point: Point, previous: S | null) => S;
  onDrop: (press: Press, slot: S) => void;
  /** Klassen für `<html>`, solange gezogen wird (DRAGGING_CLASS in use-drag.ts). */
  draggingClass: (slot: S) => string;
};

/** Setzt Klassen an `<html>`: Gezogen wird auch über Tagesköpfe, Leisten und Seitenleiste. */
const usePageClass = (classes: string) => {
  useEffect(() => {
    if (!classes) return;
    const list = classes.split(" ");
    document.documentElement.classList.add(...list);
    return () => document.documentElement.classList.remove(...list);
  }, [classes]);
};

/** Außerhalb des sichtbaren Rasters zählt dessen Rand, damit die Vorschau im Blick bleibt. */
const inSight = ({ x, y }: Point, scroller: HTMLElement | null): Point => {
  if (!scroller) return { x, y };
  const { top, bottom } = scroller.getBoundingClientRect();
  return { x, y: clamp(y, top + 1, bottom - 1) };
};

/** Der gezogene Zeitraum: folgt der Maus und dem Scrollen, bis `begin` ihn verwirft. */
const useDraggedSlot = <Press extends Point, S extends Slot>(
  scroller: RefObject<HTMLElement | null>,
  options: Options<Press, S>,
) => {
  const pressed = useRef<Press | null>(null);
  const latest = useRef<S | null>(null);
  /** Wo die Maus zuletzt war: Beim Scrollen rückt das Raster unter ihr weiter. */
  const pointer = useRef<Point>({ x: 0, y: 0 });
  /** Von wo bis wo sie dabei war: danach richtet sich, wo der Rand beginnt (edgeSpeed). */
  const reach = useRef<Reach>({ top: 0, bottom: 0 });
  const [slot, setSlot] = useState<S | null>(null);
  const current = useRef(options);
  current.current = options;

  useEdgeScroll(scroller, options.hourHeight, slot !== null, (visible) =>
    pressed.current ? edgeSpeed(pointer.current.y, reach.current, visible) : 0,
  );
  usePageClass(slot ? options.draggingClass(slot) : "");

  const follow = useCallback(
    (point: Point) => {
      const press = pressed.current;
      const prev = latest.current;
      if (!press) return;
      if (!prev && Math.hypot(point.x - press.x, point.y - press.y) < THRESHOLD) return;
      pointer.current = point;
      const { top, bottom } = reach.current;
      reach.current = { top: Math.min(top, point.y), bottom: Math.max(bottom, point.y) };
      const next = current.current.slotAt(press, inSight(point, scroller.current), prev);
      // Nur neu zeichnen, wenn eine andere Viertelstunde erreicht ist: Das Raster ist teuer.
      if (prev?.day === next.day && prev.top === next.top && prev.height === next.height) return;
      latest.current = next;
      setSlot(next);
    },
    [scroller],
  );

  /** Beginnt mit diesem Druck von vorn, ohne einen (`null`) endet das Ziehen. */
  const begin = useCallback((press: Press | null) => {
    pressed.current = press;
    if (press) reach.current = { top: press.y, bottom: press.y };
    latest.current = null;
    setSlot(null);
  }, []);

  // Am Rand oder mit dem Rad gescrollt: Unter der ruhenden Maus liegt jetzt eine andere Zeit.
  useEffect(() => {
    const onScroll = () => {
      if (latest.current) follow(pointer.current);
    };
    // `scroll` steigt nicht auf, deshalb beim Hinabsteigen.
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [follow]);

  return { slot, pressed, latest, current, follow, begin };
};

export const useGridDrag = <Press extends Point, S extends Slot>(
  /** Der Bereich, in dem das Raster scrollt. */
  scroller: RefObject<HTMLElement | null>,
  options: Options<Press, S>,
) => {
  const { slot, pressed, latest, current, follow, begin } = useDraggedSlot(scroller, options);
  /** Nach dem Ziehen gesetzt, damit der Klick am Ende nichts öffnet. */
  const suppressClick = useRef(false);
  /** Abgebrochen, die Maus aber noch gedrückt: Auch dieser Klick öffnet nichts. */
  const cancelled = useRef(false);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      // Keine Taste mehr gedrückt: Das Loslassen ging verloren, etwa an ein anderes Fenster.
      if (e.buttons === 0) return onPointerCancel();
      follow({ x: e.clientX, y: e.clientY });
    };

    const onPointerUp = () => {
      const press = pressed.current;
      const result = latest.current;
      const ended = result !== null || cancelled.current;
      begin(null);
      cancelled.current = false;
      if (!ended) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      });
      if (press && result) current.current.onDrop(press, result);
    };

    const onPointerCancel = () => {
      begin(null);
      cancelled.current = false;
    };

    /** Verwirft das Ziehen, solange die Maus noch gedrückt ist. */
    const abort = () => {
      begin(null);
      cancelled.current = true;
    };

    const onBlur = () => {
      if (latest.current) abort();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !(latest.current || cancelled.current)) return;
      // Escape gilt nur dem Ziehen, auch gehalten: Es leert kein Suchfeld und schließt nichts.
      e.preventDefault();
      e.stopPropagation();
      abort();
    };

    const listening = new AbortController();
    const { signal } = listening;
    window.addEventListener("pointermove", onPointerMove, { signal });
    window.addEventListener("pointerup", onPointerUp, { signal });
    window.addEventListener("pointercancel", onPointerCancel, { signal });
    window.addEventListener("blur", onBlur, { signal });
    window.addEventListener("keydown", onKeyDown, { capture: true, signal });
    return () => listening.abort();
  }, [pressed, latest, current, follow, begin]);

  const start = (press: Press) => {
    // Ging das letzte Loslassen verloren, gehört dessen Zeitraum nicht zu diesem Druck.
    begin(press);
    cancelled.current = false;
  };

  /** Für das Element, auf dem das Ziehen beginnt; ein Portal darin, etwa ein Dialog, zählt nicht. */
  const onClickCapture = (e: ReactMouseEvent) => {
    if (!suppressClick.current || !e.currentTarget.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  return { slot, start, onClickCapture };
};
