/**
 * Ziehen mit der Maus im Zeitraster, gemeinsam für das Aufziehen eines neuen Zeitraums
 * (use-drag-create.tsx) und das Verschieben und Längenändern eines Termins (use-drag.ts): Es beginnt
 * nach einer kleinen Schwelle, und der Klick beim Loslassen öffnet nichts. Escape oder ein Abbruch
 * durch den Browser (`pointercancel`) verwerfen es. Die Aufrufer beginnen nur mit der Maus; Touch
 * und Stift scrollen das Raster.
 */
import { type MouseEvent as ReactMouseEvent, useEffect, useRef, useState } from "react";

/** Wie weit die Maus sich bewegen muss, bis ein Ziehen beginnt (px). */
const THRESHOLD = 4;

/** Ein Zeitraum an einem Tag, in Minuten seit Mitternacht. */
export type Slot = {
  day: string;
  top: number;
  height: number;
};

type Point = { x: number; y: number };

type Options<Press extends Point, S extends Slot> = {
  /** Der Zeitraum für die Maus an diesem Punkt; `previous` fehlt bei der ersten Bewegung. */
  slotAt: (press: Press, point: Point, previous: S | null) => S;
  onDrop: (press: Press, slot: S) => void;
};

export const useGridDrag = <Press extends Point, S extends Slot>(options: Options<Press, S>) => {
  const pressed = useRef<Press | null>(null);
  const latest = useRef<S | null>(null);
  const [slot, setSlot] = useState<S | null>(null);
  /** Nach dem Ziehen gesetzt, damit der Klick am Ende nichts öffnet. */
  const suppressClick = useRef(false);
  /** Mit Escape abgebrochen, die Maus aber noch gedrückt: Auch dieser Klick öffnet nichts. */
  const cancelled = useRef(false);
  const current = useRef(options);
  current.current = options;

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const press = pressed.current;
      if (!press) return;
      const prev = latest.current;
      if (!prev && Math.hypot(e.clientX - press.x, e.clientY - press.y) < THRESHOLD) return;
      const next = current.current.slotAt(press, { x: e.clientX, y: e.clientY }, prev);
      // Nur neu zeichnen, wenn eine andere Viertelstunde erreicht ist: Das Raster ist teuer.
      if (prev?.day === next.day && prev.top === next.top && prev.height === next.height) return;
      latest.current = next;
      setSlot(next);
    };

    const reset = () => {
      pressed.current = null;
      latest.current = null;
      setSlot(null);
    };

    const onPointerUp = () => {
      const press = pressed.current;
      const result = latest.current;
      const ended = result !== null || cancelled.current;
      reset();
      cancelled.current = false;
      if (!ended) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      });
      if (press && result) current.current.onDrop(press, result);
    };

    const onPointerCancel = () => {
      reset();
      cancelled.current = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !(latest.current || cancelled.current)) return;
      // Escape gilt nur dem Ziehen, auch gehalten: Es leert kein Suchfeld und schließt nichts.
      e.preventDefault();
      e.stopPropagation();
      reset();
      cancelled.current = true;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  const start = (press: Press) => {
    // Ging das letzte Loslassen verloren, gehört dessen Zeitraum nicht zu diesem Druck.
    latest.current = null;
    setSlot(null);
    pressed.current = press;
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
