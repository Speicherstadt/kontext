/**
 * Einen Zeitraum in der Zeitleiste mit der Maus aufziehen; beim Loslassen öffnet sich ein neuer
 * Termin für ihn, in 15-Minuten-Schritten innerhalb eines Tages. Ein Klick ohne Ziehen bleibt der
 * Link der Stunde (week-grid.tsx); Touch und Stift scrollen weiter das Raster (beim Verschieben in
 * use-drag.ts bisher nur Touch, #687). Escape oder ein Abbruch durch den Browser verwerfen den
 * Zeitraum.
 */
import { useNavigate } from "@tanstack/react-router";
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { shiftLocal, timeLabel } from "@/lib/jscalendar";
import { clamp, STEP, THRESHOLD } from "./use-drag";

export type Slot = {
  day: string;
  /** Minuten seit Mitternacht. */
  top: number;
  height: number;
};

/**
 * Der aufgezogene Zeitraum zwischen dem Punkt, an dem die Maus gedrückt wurde, und dem, wo sie
 * jetzt ist, beide in Minuten seit Mitternacht. Die Viertelstunde unter dem Druckpunkt gehört
 * immer dazu, auch wenn nach oben gezogen wird.
 */
export const selectedSlot = (anchor: number, pointer: number): { top: number; height: number } => {
  const from = clamp(Math.floor(anchor / STEP) * STEP, 0, 1440 - STEP);
  const at = clamp(pointer, 0, 1440);
  const top = Math.min(from, Math.floor(at / STEP) * STEP);
  const bottom = Math.max(from + STEP, Math.ceil(at / STEP) * STEP);
  return { top, height: bottom - top };
};

/** Beginn und Ende als lokale Zeit (YYYY-MM-DDTHH:MM), wie die Adresse des Kalenders sie nimmt. */
export const slotTimes = ({ day, top, height }: Slot): { start: string; end: string } => {
  const start = `${day}T${timeLabel(top)}`;
  return { start, end: shiftLocal(`${start}:00`, height).slice(0, 16) };
};

type Drag = { day: string; column: HTMLElement; anchor: number; x: number; y: number };

export const useDragCreate = (hourHeight: number) => {
  const drag = useRef<Drag | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const latest = useRef<Slot | null>(null);
  /** Nach dem Aufziehen gesetzt, damit der Klick am Ende nicht den Link der Stunde öffnet. */
  const suppressClick = useRef(false);
  /** Mit Escape abgebrochen, die Maus aber noch gedrückt: Auch dieser Klick öffnet nichts. */
  const cancelled = useRef(false);
  const navigate = useNavigate();

  useEffect(() => {
    const minutesAt = (column: HTMLElement, y: number) =>
      ((y - column.getBoundingClientRect().top) / hourHeight) * 60;

    const onPointerMove = (e: PointerEvent) => {
      const state = drag.current;
      if (!state) return;
      if (!latest.current && Math.hypot(e.clientX - state.x, e.clientY - state.y) < THRESHOLD)
        return;
      const next = selectedSlot(state.anchor, minutesAt(state.column, e.clientY));
      const prev = latest.current;
      // Nur neu zeichnen, wenn eine andere Viertelstunde erreicht ist: Das Raster ist teuer.
      if (prev && prev.top === next.top && prev.height === next.height) return;
      latest.current = { day: state.day, ...next };
      setSlot(latest.current);
    };

    const reset = () => {
      const result = latest.current;
      drag.current = null;
      latest.current = null;
      setSlot(null);
      return result;
    };

    const swallowClick = () => {
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      });
    };

    const onPointerUp = () => {
      const result = reset();
      if (cancelled.current) {
        cancelled.current = false;
        swallowClick();
        return;
      }
      if (!result) return;
      swallowClick();
      void navigate({
        to: "/calendar",
        search: (prev) => ({ ...prev, event: "new", ...slotTimes(result) }),
      });
    };

    const onPointerCancel = () => {
      reset();
      cancelled.current = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !latest.current) return;
      reset();
      cancelled.current = true;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [hourHeight, navigate]);

  /** Props für die Spalte eines Tages; nur ein Druck auf eine freie Stunde (`data-new-slot`) zählt. */
  const handlers = (day: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const hour = (e.target as HTMLElement).closest<HTMLElement>("[data-new-slot]");
      if (!hour) return;
      const column = e.currentTarget;
      drag.current = {
        day,
        column,
        anchor: ((e.clientY - column.getBoundingClientRect().top) / hourHeight) * 60,
        x: e.clientX,
        y: e.clientY,
      };
      // Kein Markieren von Text und kein natives Ziehen des Links. Das nimmt der Stunde auch den
      // Fokus, den sie sonst bekäme; ohne ihn fiele er nach dem Dialog auf die Seite zurück. Ohne
      // Rahmen wie bei jedem Klick mit der Maus.
      e.preventDefault();
      hour.focus({ preventScroll: true, focusVisible: false });
    },
    onClickCapture: (e: ReactMouseEvent) => {
      if (!suppressClick.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  return { slot, handlers };
};

/** Der Zeitraum, der für einen neuen Termin aufgezogen wird. */
export const NewSlot = ({ slot, hourHeight }: { slot: Slot; hourHeight: number }) => (
  <div
    data-testid="new-slot-preview"
    // Deckend getönt, damit die Zeit nicht über dem Text eines Termins darunter liegt; mindestens so
    // hoch wie ihre Zeile, wie die Terminblöcke (DragPreview).
    className="pointer-events-none absolute right-[3px] left-[3px] z-10 rounded-lg border border-accent bg-[color-mix(in_srgb,var(--accent)_10%,var(--bg))] px-2 py-1 font-mono text-[11px] text-fg"
    style={{
      top: (slot.top / 60) * hourHeight,
      height: Math.max((slot.height / 60) * hourHeight - 3, 20),
    }}
  >
    {timeLabel(slot.top)}–{timeLabel(slot.top + slot.height)}
  </div>
);
