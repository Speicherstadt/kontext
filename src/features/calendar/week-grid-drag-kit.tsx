/** Das Zeitraster mit zwei Terminen in jsdom und die Maus dafür, für die Tests des Ziehens. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import type { Moved } from "./use-drag";
import { WeekGrid } from "./week-grid";

/** Gerufen, wenn ein Klick einen Termin oder eine Stunde öffnet. */
const opened = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, params, ...rest }: Record<string, unknown>) => (
    <a href="/calendar" {...rest} onClick={opened}>
      {children as never}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("./event-menu", () => ({ EventMenu: ({ children }: { children: ReactNode }) => children }));

export const DAYS = ["2026-12-14", "2026-12-15"];
/** Breite einer Tagesspalte in diesen Tests; eine Stunde ist 56 px hoch, 10:00 liegt bei 560. */
export const COLUMN = 100;

/** Der sichtbare Ausschnitt des Rasters: Es scrollt, sobald die Maus näher als 16 px am Rand ist. */
export const VISIBLE = { top: 100, bottom: 1000 };
export const scroller = () => document.querySelector<HTMLElement>(".overflow-y-auto")!;

// jsdom rechnet kein Layout: Die Blöcke liegen an ihrem `top`, die Spalte ergibt sich aus x.
const elementsFromPoint = document.elementsFromPoint;
beforeEach(() => {
  document.elementsFromPoint = (x: number) =>
    [document.querySelector(`[data-day="${DAYS[Math.floor(x / COLUMN)]}"]`)].filter(
      (column) => column !== null,
    );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this === scroller())
      return new DOMRect(0, VISIBLE.top, 2 * COLUMN, VISIBLE.bottom - VISIBLE.top);
    return new DOMRect(0, Number.parseFloat(this.style.top) || 0, COLUMN, 0);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  opened.mockClear();
  document.elementsFromPoint = elementsFromPoint;
});

const occurrence = (id: string, day: string) =>
  ({
    id,
    accountId: "a",
    baseEventId: "serie",
    recurrenceId: `${day}T10:00:00`,
    calendarIds: { c1: true },
    title: `Besprechung ${id}`,
    start: `${day}T10:00:00`,
    duration: "PT1H",
  }) as unknown as CalendarEvent;
export const events = [occurrence("e1", DAYS[0]!), occurrence("e2", DAYS[1]!)];

export const show = () => {
  const onMove = vi.fn<(moved: Moved) => void>();
  const onRender = vi.fn();
  render(
    <Profiler id="grid" onRender={onRender}>
      <WeekGrid
        days={DAYS}
        events={events}
        isInvitation={() => false}
        canMove={() => true}
        onMove={onMove}
      />
    </Profiler>,
  );
  return { onMove, onRender };
};

export const first = () => screen.getByText("Besprechung e1");
export const edge = () =>
  document.querySelector<HTMLElement>(`[data-day="${DAYS[0]}"] [data-resize]`)!;
export const press = (target: HTMLElement, clientY: number, pointerType = "mouse") =>
  fireEvent.pointerDown(target, { button: 0, pointerType, clientX: 10, clientY });
export const drag = (clientY: number, clientX = 10) =>
  fireEvent.pointerMove(window, { clientX, clientY, buttons: 1 });
export const release = () => fireEvent.pointerUp(window);
export const preview = () => screen.queryByTestId("drag-preview");

// Als `export const` lässt Vitest ein `vi.hoisted` nicht zu.
export { opened };
