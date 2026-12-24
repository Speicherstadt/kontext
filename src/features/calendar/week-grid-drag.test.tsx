import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type CalendarEvent, toLocal } from "@/lib/jscalendar";
import type { Moved } from "./use-drag";
import { WeekGrid } from "./week-grid";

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

const DAYS = ["2026-12-14", "2026-12-15"];
/** Breite einer Tagesspalte in diesen Tests; eine Stunde ist 56 px hoch, 10:00 liegt bei 560. */
const COLUMN = 100;

// jsdom rechnet kein Layout: Die Blöcke liegen an ihrem `top`, die Spalte ergibt sich aus x.
const elementsFromPoint = document.elementsFromPoint;
beforeEach(() => {
  document.elementsFromPoint = (x: number) => [
    document.querySelector(`[data-day="${DAYS[Math.floor(x / COLUMN)]}"]`)!,
  ];
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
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
const events = [occurrence("e1", DAYS[0]!), occurrence("e2", DAYS[1]!)];

const show = () => {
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

const first = () => screen.getByText("Besprechung e1");
const edge = () => document.querySelector<HTMLElement>(`[data-day="${DAYS[0]}"] [data-resize]`)!;
const press = (target: HTMLElement, clientY: number, pointerType = "mouse") =>
  fireEvent.pointerDown(target, { button: 0, pointerType, clientX: 10, clientY });
const drag = (clientY: number, clientX = 10) => fireEvent.pointerMove(window, { clientX, clientY });
const release = () => fireEvent.pointerUp(window);
const preview = () => screen.queryByTestId("drag-preview");

const DRAGS = [
  { name: "Verschieben", target: first, from: 570, to: 626, shown: "11:00–12:00" },
  { name: "Ändern der Länge", target: edge, from: 614, to: 644, shown: "10:00–11:30" },
];

describe.each(DRAGS)("$name eines Termins", ({ target, from, to, shown }) => {
  it("speichert beim Loslassen genau diesen Termin und öffnet ihn nicht", () => {
    const { onMove } = show();
    press(target(), from);
    drag(to);
    expect(preview()?.textContent).toContain(shown);
    release();
    fireEvent.click(first());

    expect(onMove).toHaveBeenCalledTimes(1);
    const { event, start, end } = onMove.mock.calls[0]![0];
    expect(event).toBe(events[0]);
    expect(`${toLocal(start).slice(11, 16)}–${toLocal(end).slice(11, 16)}`).toBe(shown);
    expect(opened).not.toHaveBeenCalled();
  });

  it("bricht mit Escape ab: Der Termin bleibt, wo er war, und öffnet sich beim Loslassen nicht", () => {
    const { onMove } = show();
    press(target(), from);
    drag(to);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(preview()).toBeNull();
    expect(first().closest("a")?.textContent).toContain("10:00–11:00");
    // Weiter bewegt mit gedrückter Maus fängt es nicht von vorn an.
    drag(to + 56);
    expect(preview()).toBeNull();
    release();
    fireEvent.click(first());

    expect(onMove).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
  });

  it("speichert nichts, wenn der Browser das Ziehen abbricht", () => {
    const { onMove } = show();
    press(target(), from);
    drag(to);
    fireEvent.pointerCancel(window);

    expect(preview()).toBeNull();
    expect(onMove).not.toHaveBeenCalled();
  });

  it("zeichnet das Raster innerhalb derselben Viertelstunde nicht neu", () => {
    const { onRender } = show();
    press(target(), from);
    drag(to);
    const before = onRender.mock.calls.length;
    drag(to + 1);
    drag(to + 3);
    expect(onRender).toHaveBeenCalledTimes(before);
    // Eine Viertelstunde (14 px) weiter schon.
    drag(to + 14);
    expect(onRender).toHaveBeenCalledTimes(before + 1);
  });

  it.each(["pen", "touch"])("überlässt %s dem Scrollen", (pointerType) => {
    const { onMove } = show();
    // Nicht abgefangen, sonst scrollt der Browser nicht.
    expect(press(target(), from, pointerType)).toBe(true);
    drag(to);
    expect(preview()).toBeNull();
    release();
    expect(onMove).not.toHaveBeenCalled();
  });
});

describe("Escape beim Ziehen", () => {
  it("bricht nur das Ziehen ab, auch gehalten, und wirkt nach dem Loslassen wieder überall", () => {
    show();
    const elsewhere = vi.fn();
    document.addEventListener("keydown", elsewhere, true);
    const pressEscape = () => fireEvent.keyDown(document.body, { key: "Escape" });
    try {
      press(first(), 570);
      drag(626);
      // Verhindert ist auch die Vorgabe des Browsers: Ein Suchfeld mit Fokus behält seinen Text.
      expect(pressEscape()).toBe(false);
      expect(pressEscape()).toBe(false);
      expect(elsewhere).not.toHaveBeenCalled();
      release();
      pressEscape();
      expect(elsewhere).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", elsewhere, true);
    }
  });

  it("lässt nach dem Abbruch den nächsten Klick und das nächste Ziehen wieder zu", async () => {
    const { onMove } = show();
    press(first(), 570);
    drag(626);
    fireEvent.keyDown(window, { key: "Escape" });
    release();
    await new Promise((done) => setTimeout(done));

    press(first(), 570);
    release();
    fireEvent.click(first());
    expect(opened).toHaveBeenCalledTimes(1);

    press(first(), 570);
    drag(570, COLUMN + 10);
    release();
    expect(toLocal(onMove.mock.calls[0]![0].start)).toBe("2026-12-15T10:00:00");
  });
});

describe("Ziehen ohne gemeldetes Loslassen", () => {
  it("überträgt den gezogenen Zeitraum nicht auf den Termin, den man danach anklickt", () => {
    const { onMove } = show();
    press(first(), 570);
    drag(626);
    // Das Loslassen ging verloren, etwa an einen Systemdialog; danach ein Klick auf einen anderen Termin.
    const second = () => screen.getByText("Besprechung e2");
    press(second(), 570);
    release();
    fireEvent.click(second());

    expect(onMove).not.toHaveBeenCalled();
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
