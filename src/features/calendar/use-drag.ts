/**
 * Moving and resizing appointments in the time grid with the mouse, in 15-minute steps. The day
 * under the pointer is found by its `data-day` column. Touch keeps scrolling the grid; on a phone
 * the dialog changes the time.
 */
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type CalendarEvent,
  eventKey,
  eventTimes,
  fromLocal,
  minutesInDay,
  shiftLocal,
  timeLabel,
} from "@/lib/jscalendar";

/** Das Raster in Minuten und wie weit die Maus sich bewegen muss, bis ein Ziehen beginnt (px). */
export const STEP = 15;
export const THRESHOLD = 4;

const snap = (minutes: number): number => Math.round(minutes / STEP) * STEP;
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export type DragPreview = {
  id: string;
  day: string;
  /** Minutes since midnight. */
  top: number;
  height: number;
};

type Drag = {
  event: CalendarEvent;
  mode: "move" | "resize";
  x: number;
  y: number;
  /** Where in the block the pointer grabbed it, in minutes from its top. */
  grab: number;
  length: number;
  started: boolean;
};

export type Moved = { event: CalendarEvent; start: Date; end: Date; resized: boolean };

/**
 * Start and end of a dropped block. The grid's rows are wall-clock minutes (minutesInDay), so a
 * resized end is the row it was pulled to, also on the day the clocks change; movePatch writes the
 * wall-clock length from it. A moved block keeps its length.
 */
export const droppedTimes = (drop: DragPreview, mode: Drag["mode"]): { start: Date; end: Date } => {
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
 * Klassen für das Raster, solange gezogen wird: überall der Zeiger dafür, auch über Stunden und
 * anderen Terminen mit eigenem Zeiger, über die man zieht; der gezogene Termin selbst ist
 * ausgeblendet (DESIGN.md, Zeiger im Zeitraster). Beim Aufziehen schweigt zudem das Grau der Stunde
 * unter dem Zeiger; die Vorschau zeigt den Zeitraum.
 */
export const draggingClass = (creating: boolean, dragging: Drag["mode"] | null): string => {
  if (creating)
    return "cursor-row-resize [&_*]:cursor-row-resize [&_[data-new-slot]]:bg-transparent!";
  if (dragging === "resize") return "cursor-row-resize [&_*]:cursor-row-resize";
  if (dragging === "move") return "cursor-grabbing [&_*]:cursor-grabbing";
  return "";
};

export const useDragEvents = (hourHeight: number, onMove: (moved: Moved) => void) => {
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<DragPreview | null>(null);
  /** Was gerade gezogen wird, nach der Schwelle: Das Raster zeigt dann überall den Zeiger dafür. */
  const [dragging, setDragging] = useState<Drag["mode"] | null>(null);
  /** Set after a drag so the click that ends it does not open the event. */
  const suppressClick = useRef(false);
  const latest = useRef<DragPreview | null>(null);
  const move = useRef(onMove);
  move.current = onMove;

  useEffect(() => {
    const position = (x: number, y: number): DragPreview | null => {
      const state = drag.current!;
      const column = dayAt(x, y);
      if (!column) return latest.current;
      const pointer = ((y - column.getBoundingClientRect().top) / hourHeight) * 60;
      const day = column.dataset.day!;
      if (state.mode === "resize") {
        const top = latest.current?.top ?? 0;
        return {
          id: eventKey(state.event),
          day: latest.current?.day ?? day,
          top,
          height: clamp(snap(pointer) - top, STEP, 1440 - top),
        };
      }
      const top = clamp(snap(pointer - state.grab), 0, 1440 - STEP);
      return { id: eventKey(state.event), day, top, height: state.length };
    };

    const onPointerMove = (e: PointerEvent) => {
      const state = drag.current;
      if (!state) return;
      if (!state.started) {
        if (Math.hypot(e.clientX - state.x, e.clientY - state.y) < THRESHOLD) return;
        state.started = true;
      }
      latest.current = position(e.clientX, e.clientY);
      setPreview(latest.current);
      setDragging(state.mode);
    };

    const onPointerUp = () => {
      const state = drag.current;
      const result = latest.current;
      drag.current = null;
      latest.current = null;
      setPreview(null);
      setDragging(null);
      if (!state?.started || !result) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      });
      const { start, end } = droppedTimes(result, state.mode);
      const before = eventTimes(state.event);
      if (start.getTime() === before.start.getTime() && end.getTime() === before.end.getTime())
        return;
      move.current({ event: state.event, start, end, resized: state.mode === "resize" });
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [hourHeight]);

  /**
   * Props for the block of an event that may be moved. Only what happens on the block itself
   * counts: React passes events up from a portal too, such as from the task dialog of the block's
   * right-click menu (event-menu.tsx), which a drag would take out of the grid.
   */
  const handlers = (event: CalendarEvent, day: string) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      if (!e.currentTarget.contains(e.target as Node)) return;
      const { start, end } = eventTimes(event);
      const top = minutesInDay(start, day);
      const length = Math.max(STEP, Math.round((end.getTime() - start.getTime()) / 60_000));
      const mode = (e.target as HTMLElement).closest("[data-resize]") ? "resize" : "move";
      const rect = e.currentTarget.getBoundingClientRect();
      drag.current = {
        event,
        mode,
        x: e.clientX,
        y: e.clientY,
        grab: ((e.clientY - rect.top) / hourHeight) * 60,
        length,
        started: false,
      };
      latest.current = { id: eventKey(event), day, top, height: length };
      // No text selection or native link dragging while moving.
      e.preventDefault();
    },
    onClickCapture: (e: ReactMouseEvent) => {
      if (suppressClick.current && e.currentTarget.contains(e.target as Node)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  });

  return { preview, dragging, handlers };
};
