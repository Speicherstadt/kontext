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

/** Der sichtbare Ausschnitt des Rasters: Es scrollt, sobald die Maus näher als 40 px am Rand ist. */
const VISIBLE = { top: 100, bottom: 1000 };
const scroller = () => document.querySelector<HTMLElement>(".overflow-y-auto")!;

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

const html = document.documentElement;
/** Die erste Stunde eines Tages, von der man einen Zeitraum aufzieht. */
const hour = () => document.querySelector<HTMLElement>(`[data-day="${DAYS[0]}"] [data-new-slot]`)!;
const newSlot = () => screen.queryByTestId("new-slot-preview");

const ALL_DRAGS = [
  { name: "Verschieben", target: first, shownBy: preview, cursor: "cursor-grabbing" },
  { name: "Ändern der Länge", target: edge, shownBy: preview, cursor: "cursor-row-resize" },
  { name: "Aufziehen", target: hour, shownBy: newSlot, cursor: "cursor-row-resize" },
];

describe.each(ALL_DRAGS)("Rand und Zeiger beim $name", ({ target, shownBy, cursor }) => {
  const reduceMotion = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));
  beforeEach(() => {
    vi.useFakeTimers();
    reduceMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const begin = () => {
    const shown = show();
    scroller().scrollTop = 300;
    press(target(), 614);
    drag(670);
    return shown;
  };
  /** Wie weit das Raster in dieser Zeit gescrollt ist. */
  const scrolledIn = (ms: number) => {
    const before = scroller().scrollTop;
    vi.advanceTimersByTime(ms);
    return scroller().scrollTop - before;
  };

  it("scrollt am unteren Rand nach unten, am oberen nach oben, dazwischen nicht", () => {
    begin();
    expect(scrolledIn(500)).toBe(0);
    drag(VISIBLE.bottom + 50);
    expect(scrolledIn(500)).toBeGreaterThan(50);
    drag(VISIBLE.top - 50);
    expect(scrolledIn(500)).toBeLessThan(-50);
    drag(670);
    expect(scrolledIn(500)).toBe(0);
  });

  it("springt bei weniger Bewegung in ganzen Stunden", () => {
    reduceMotion(true);
    begin();
    drag(VISIBLE.bottom + 50);
    const steps = Array.from({ length: 60 }, () => scrolledIn(20)).filter((step) => step !== 0);
    expect(steps.length).toBeGreaterThan(1);
    expect(new Set(steps)).toEqual(new Set([56]));
  });

  it("rechnet die Vorschau beim Scrollen neu, auch ohne Bewegung der Maus", () => {
    begin();
    const before = shownBy()!.textContent;
    // jsdom verschiebt beim Scrollen nichts: Die Spalte liegt danach zwei Stunden höher.
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
      this: HTMLElement,
    ) {
      return this === scroller()
        ? new DOMRect(0, VISIBLE.top, 2 * COLUMN, VISIBLE.bottom - VISIBLE.top)
        : new DOMRect(0, -112, COLUMN, 0);
    });
    fireEvent.scroll(scroller());
    expect(shownBy()!.textContent).not.toBe(before);
  });

  it("zeigt den Zeiger auf der ganzen Seite, bis losgelassen wird", () => {
    begin();
    expect(html.classList).toContain(cursor);
    release();
    expect(html.className).toBe("");
  });

  it.each([
    { end: "Escape", by: () => fireEvent.keyDown(window, { key: "Escape" }) },
    { end: "pointercancel", by: () => fireEvent.pointerCancel(window) },
    { end: "Wechsel in ein anderes Fenster", by: () => fireEvent.blur(window) },
    { end: "Loslassen", by: release },
    { end: "Verlassen der Seite", by: cleanup },
  ])("beendet Scrollen und Zeiger bei $end", ({ end, by }) => {
    const { onMove } = begin();
    drag(VISIBLE.bottom + 50);
    expect(scrolledIn(200)).toBeGreaterThan(0);
    const grid = scroller();
    by();
    const before = grid.scrollTop;
    vi.advanceTimersByTime(500);
    expect(grid.scrollTop).toBe(before);
    expect(html.className).toBe("");
    if (end !== "Loslassen") expect(onMove).not.toHaveBeenCalled();
  });
});

describe("Grau der Stunde unter der Maus", () => {
  it("schweigt beim Aufziehen und bleibt beim Verschieben", () => {
    show();
    press(hour(), 614);
    drag(670);
    expect(html.className).toContain("[&_[data-new-slot]]:bg-transparent!");
    release();
    press(first(), 570);
    drag(626);
    expect(html.className).not.toContain("data-new-slot");
  });
});

describe("Ziehen neben dem Raster", () => {
  it("behält den Tag und folgt der Höhe der Maus", () => {
    show();
    press(first(), 570);
    drag(626, 5 * COLUMN);
    expect(preview()?.textContent).toContain("11:00–12:00");
    expect(preview()?.closest("[data-day]")?.getAttribute("data-day")).toBe(DAYS[0]);
  });
});
