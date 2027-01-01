/**
 * Ziehen mit der Maus im Zeitraster, gemeinsam für das Aufziehen eines neuen Zeitraums
 * (use-drag-create.tsx) und das Verschieben und Längenändern eines Termins (use-drag.ts): Es beginnt
 * nach einer kleinen Schwelle, und der Klick beim Loslassen öffnet nichts. Escape oder ein Abbruch
 * durch den Browser (`pointercancel`) verwerfen es, ein Wechsel in ein anderes Fenster auch: Dort
 * geht das Loslassen verloren. Am Rand scrollt das Raster mit (use-edge-scroll.ts), und der Zeiger
 * gilt auf der ganzen Seite. Die Aufrufer beginnen nur mit der Maus; Touch und Stift scrollen das
 * Raster.
 */
import {
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { edgeSpeed, useEdgeScroll } from "./use-edge-scroll";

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
  const [slot, setSlot] = useState<S | null>(null);
  const current = useRef(options);
  current.current = options;

  useEdgeScroll(scroller, slot !== null, (visible) =>
    pressed.current ? edgeSpeed(pointer.current.y, pressed.current.y, visible) : 0,
  );
  usePageClass(slot ? options.draggingClass(slot) : "");

  const follow = useCallback(
    (point: Point) => {
      const press = pressed.current;
      const prev = latest.current;
      if (!press) return;
      if (!prev && Math.hypot(point.x - press.x, point.y - press.y) < THRESHOLD) return;
      pointer.current = point;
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
  /** Mit Escape abgebrochen, die Maus aber noch gedrückt: Auch dieser Klick öffnet nichts. */
  const cancelled = useRef(false);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => follow({ x: e.clientX, y: e.clientY });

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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !(latest.current || cancelled.current)) return;
      // Escape gilt nur dem Ziehen, auch gehalten: Es leert kein Suchfeld und schließt nichts.
      e.preventDefault();
      e.stopPropagation();
      begin(null);
      cancelled.current = true;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onPointerCancel);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("blur", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
    };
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
