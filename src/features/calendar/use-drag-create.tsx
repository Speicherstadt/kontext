/**
 * Einen Zeitraum in der Zeitleiste mit der Maus aufziehen; beim Loslassen öffnet sich ein neuer
 * Termin für ihn, in 15-Minuten-Schritten innerhalb eines Tages. Ein Klick ohne Ziehen bleibt der
 * Link der Stunde (week-grid.tsx); Touch scrollt weiter das Raster, wie beim Verschieben
 * (use-drag.ts).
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
  const navigate = useNavigate();

  useEffect(() => {
    const minutesAt = (column: HTMLElement, y: number) =>
      ((y - column.getBoundingClientRect().top) / hourHeight) * 60;

    const onPointerMove = (e: PointerEvent) => {
      const state = drag.current;
      if (!state) return;
      if (!latest.current && Math.hypot(e.clientX - state.x, e.clientY - state.y) < THRESHOLD)
        return;
      latest.current = {
        day: state.day,
        ...selectedSlot(state.anchor, minutesAt(state.column, e.clientY)),
      };
      setSlot(latest.current);
    };

    const onPointerUp = () => {
      const result = latest.current;
      drag.current = null;
      latest.current = null;
      setSlot(null);
      if (!result) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      });
      void navigate({
        to: "/calendar",
        search: (prev) => ({ ...prev, event: "new", ...slotTimes(result) }),
      });
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [hourHeight, navigate]);

  /** Props für die Spalte eines Tages; nur ein Druck auf eine freie Stunde (`data-new-slot`) zählt. */
  const handlers = (day: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      if (!(e.target as HTMLElement).closest("[data-new-slot]")) return;
      const column = e.currentTarget;
      drag.current = {
        day,
        column,
        anchor: ((e.clientY - column.getBoundingClientRect().top) / hourHeight) * 60,
        x: e.clientX,
        y: e.clientY,
      };
      // Kein Markieren von Text und kein natives Ziehen des Links.
      e.preventDefault();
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
    className="pointer-events-none absolute right-[3px] left-[3px] z-10 rounded-lg border border-accent bg-accent/10 px-2 py-1 font-mono text-[11px] text-fg"
    style={{
      top: (slot.top / 60) * hourHeight,
      height: (slot.height / 60) * hourHeight - 3,
    }}
  >
    {timeLabel(slot.top)}–{timeLabel(slot.top + slot.height)}
  </div>
);
