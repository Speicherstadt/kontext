/**
 * Moving and resizing appointments in the time grid with the mouse, in 15-minute steps. The day
 * under the pointer is found by its `data-day` column. Touch and pen keep scrolling the grid; on a
 * phone the dialog changes the time. Escape, pointercancel and switching to another window
 * leave the event where it was (use-grid-drag.ts).
 */
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  type CalendarEvent,
  eventKey,
  eventTimes,
  fromLocal,
  minutesInDay,
  shiftLocal,
  timeLabel,
} from "@/lib/jscalendar";
import { clamp, type Slot, useGridDrag } from "./use-grid-drag";

/** Das Raster in Minuten. */
export const STEP = 15;

const snap = (minutes: number): number => Math.round(minutes / STEP) * STEP;

export type DragPreview = Slot & { id: string };

type Mode = "move" | "resize";

type Drag = {
  event: CalendarEvent;
  mode: Mode;
  x: number;
  y: number;
  /** Where in the block the pointer grabbed it, in minutes from its top. */
  grab: number;
  /** The block before the drag. */
  origin: DragPreview;
};

export type Moved = { event: CalendarEvent; start: Date; end: Date; resized: boolean };

/**
 * Start and end of a dropped block. The grid's rows are wall-clock minutes (minutesInDay), so a
 * resized end is the row it was pulled to, also on the day the clocks change; movePatch writes the
 * wall-clock length from it. A moved block keeps its length.
 */
export const droppedTimes = (drop: DragPreview, mode: Mode): { start: Date; end: Date } => {
  const startLocal = `${drop.day}T${timeLabel(drop.top)}:00`;
  const start = fromLocal(startLocal);
  const end =
    mode === "resize"
      ? fromLocal(shiftLocal(startLocal, drop.height))
      : new Date(start.getTime() + drop.height * 60_000);
  return { start, end };
};

const dayAt = (x: number, y: number): HTMLElement | undefined =>
  document
    .elementsFromPoint(x, y)
    .find((el): el is HTMLElement => el instanceof HTMLElement && Boolean(el.dataset.day));

/**
 * Klassen für `<html>`, solange gezogen wird: überall der Zeiger dafür, auch über Knöpfen, Stunden
 * und anderen Terminen mit eigenem Zeiger, über die man zieht; der gezogene Termin selbst ist
 * ausgeblendet (DESIGN.md, Zeiger im Zeitraster). Beim Aufziehen schweigt zudem das Grau der Stunde
 * unter dem Zeiger; die Vorschau zeigt den Zeitraum.
 */
export const DRAGGING_CLASS = {
  create: "cursor-row-resize [&_*]:cursor-row-resize! [&_[data-new-slot]]:bg-transparent!",
  resize: "cursor-row-resize [&_*]:cursor-row-resize!",
  move: "cursor-grabbing [&_*]:cursor-grabbing!",
};

export const useDragEvents = (
  hourHeight: number,
  scroller: RefObject<HTMLElement | null>,
  onMove: (moved: Moved) => void,
) => {
  const { slot, start, onClickCapture } = useGridDrag<Drag, DragPreview & { mode: Mode }>(
    scroller,
    {
      hourHeight,
      slotAt: ({ mode, grab, origin }, { x, y }, previous) => {
        const last = previous ?? { ...origin, mode };
        // Neben dem Raster bleibt der Tag, die Höhe der Maus zählt weiter.
        const column =
          dayAt(x, y) ?? scroller.current?.querySelector<HTMLElement>(`[data-day="${last.day}"]`);
        if (!column) return last;
        const pointer = ((y - column.getBoundingClientRect().top) / hourHeight) * 60;
        return mode === "resize"
          ? { ...last, height: clamp(snap(pointer) - last.top, STEP, 1440 - last.top) }
          : {
              ...last,
              day: column.dataset.day!,
              // Nicht über Mitternacht: Ziehen lässt sich nur, was in einen Tag passt (week-grid.tsx).
              top: clamp(snap(pointer - grab), 0, Math.max(0, 1440 - last.height)),
            };
      },
      onDrop: ({ event, mode }, drop) => {
        const { start, end } = droppedTimes(drop, mode);
        const before = eventTimes(event);
        if (start.getTime() === before.start.getTime() && end.getTime() === before.end.getTime())
          return;
        onMove({ event, start, end, resized: mode === "resize" });
      },
      draggingClass: ({ mode }) => DRAGGING_CLASS[mode],
    },
  );

  /**
   * Props for the block of an event that may be moved. Only what happens on the block itself
   * counts: React passes events up from a portal too, such as from the task dialog of the block's
   * right-click menu (event-menu.tsx), which a drag would take out of the grid.
   */
  const handlers = (event: CalendarEvent, day: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      if (!e.currentTarget.contains(e.target as Node)) return;
      const { start: from, end } = eventTimes(event);
      const rect = e.currentTarget.getBoundingClientRect();
      start({
        event,
        mode: (e.target as HTMLElement).closest("[data-resize]") ? "resize" : "move",
        x: e.clientX,
        y: e.clientY,
        grab: ((e.clientY - rect.top) / hourHeight) * 60,
        origin: {
          id: eventKey(event),
          day,
          top: minutesInDay(from, day),
          height: Math.max(STEP, Math.round((end.getTime() - from.getTime()) / 60_000)),
        },
      });
      // No text selection or native link dragging while moving.
      e.preventDefault();
    },
    onClickCapture,
  });

  return { preview: slot, handlers };
};
