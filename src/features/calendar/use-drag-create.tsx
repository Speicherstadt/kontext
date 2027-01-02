/**
 * Einen Zeitraum in der Zeitleiste mit der Maus aufziehen; beim Loslassen öffnet sich ein neuer
 * Termin für ihn, in 15-Minuten-Schritten innerhalb eines Tages. Ein Klick ohne Ziehen bleibt der
 * Link der Stunde (week-grid.tsx); Touch und Stift scrollen weiter das Raster. Escape, ein
 * Abbruch durch den Browser oder ein Fensterwechsel verwerfen den Zeitraum (use-grid-drag.ts).
 */
import { useNavigate } from "@tanstack/react-router";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { shiftLocal, timeLabel } from "@/lib/jscalendar";
import { DRAGGING_CLASS, STEP } from "./use-drag";
import { clamp, type Slot, useGridDrag } from "./use-grid-drag";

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

export const useDragCreate = (hourHeight: number, scroller: RefObject<HTMLElement | null>) => {
  const navigate = useNavigate();
  const minutesAt = (column: HTMLElement, y: number) =>
    ((y - column.getBoundingClientRect().top) / hourHeight) * 60;
  const { slot, start, onClickCapture } = useGridDrag<Drag, Slot>(scroller, {
    hourHeight,
    slotAt: ({ day, column, anchor }, { y }) => ({
      day,
      ...selectedSlot(anchor, minutesAt(column, y)),
    }),
    onDrop: (_, dropped) =>
      void navigate({
        to: "/calendar",
        search: (prev) => ({ ...prev, date: dropped.day, event: "new", ...slotTimes(dropped) }),
      }),
    draggingClass: () => DRAGGING_CLASS.create,
  });

  /** Props für die Spalte eines Tages; nur ein Druck auf eine freie Stunde (`data-new-slot`) zählt. */
  const handlers = (day: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      const hour = (e.target as HTMLElement).closest<HTMLElement>("[data-new-slot]");
      if (!hour) return;
      const column = e.currentTarget;
      start({ day, column, anchor: minutesAt(column, e.clientY), x: e.clientX, y: e.clientY });
      // Kein Markieren von Text und kein natives Ziehen des Links. Das nimmt der Stunde auch den
      // Fokus, den sie sonst bekäme; ohne ihn fiele er nach dem Dialog auf die Seite zurück. Ohne
      // Rahmen wie bei jedem Klick mit der Maus.
      e.preventDefault();
      hour.focus({ preventScroll: true, focusVisible: false });
    },
    onClickCapture,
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
    {/* Bleibt oben im Blick, wenn das Raster beim Ziehen mitscrollt. */}
    <div className="sticky top-1">
      {timeLabel(slot.top)}–{timeLabel(slot.top + slot.height)}
    </div>
  </div>
);
