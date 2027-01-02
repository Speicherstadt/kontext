import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COLUMN,
  DAYS,
  drag,
  edge,
  first,
  opened,
  press,
  preview,
  release,
  scroller,
  show,
  VISIBLE,
} from "./week-grid-drag-kit";

const html = document.documentElement;
/** Die erste Stunde eines Tages, von der man einen Zeitraum aufzieht. */
const hour = () => document.querySelector<HTMLElement>(`[data-day="${DAYS[0]}"] [data-new-slot]`)!;
const newSlot = () => screen.queryByTestId("new-slot-preview");

const ALL_DRAGS = [
  {
    name: "Verschieben",
    target: first,
    shownBy: preview,
    cursor: "cursor-grabbing",
    scrolled: "13:00–14:00",
  },
  {
    name: "Ändern der Länge",
    target: edge,
    shownBy: preview,
    cursor: "cursor-row-resize",
    scrolled: "10:00–14:00",
  },
  {
    name: "Aufziehen",
    target: hour,
    shownBy: newSlot,
    cursor: "cursor-row-resize",
    scrolled: "10:45–14:00",
  },
];

describe.each(ALL_DRAGS)("Rand und Zeiger beim $name", ({ target, shownBy, cursor, scrolled }) => {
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
    // jsdom verschiebt beim Scrollen nichts: Die Spalte liegt danach zwei Stunden höher.
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
      this: HTMLElement,
    ) {
      return this === scroller()
        ? new DOMRect(0, VISIBLE.top, 2 * COLUMN, VISIBLE.bottom - VISIBLE.top)
        : new DOMRect(0, -112, COLUMN, 0);
    });
    fireEvent.scroll(scroller());
    expect(shownBy()!.textContent).toContain(scrolled);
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

describe("Wechsel in ein anderes Fenster beim Ziehen", () => {
  it.each([
    { name: "Aufziehen", target: hour, from: 614 },
    { name: "Verschieben", target: first, from: 570 },
  ])("öffnet beim Loslassen danach nichts ($name)", ({ target, from }) => {
    show();
    press(target(), from);
    drag(from + 26);
    fireEvent.blur(window);
    release();
    fireEvent.click(target());
    expect(opened).not.toHaveBeenCalled();
  });

  it("lässt Escape nach einem Wechsel ohne Ziehen wirken", () => {
    show();
    fireEvent.blur(window);
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
  });

  it("lässt Escape wieder wirken, wenn das Loslassen dort verloren ging", () => {
    show();
    press(first(), 570);
    drag(626);
    fireEvent.blur(window);
    // Zurück in der Seite, ohne gedrückte Taste.
    fireEvent.pointerMove(window, { clientX: 10, clientY: 300, buttons: 0 });
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
  });
});

describe("Vorschau und Mitscrollen am Rand", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("scrollt nicht, wenn der Termin auf dem Beginn des Arbeitstags liegt, 8 px unter dem Rand", () => {
    show();
    press(first(), 561);
    scroller().scrollTop = 384;
    // Gefasst 1 px unter der Oberkante: Die Maus ist dann 9 px unter dem Rand.
    drag(VISIBLE.top + 9);
    vi.advanceTimersByTime(1000);
    expect(scroller().scrollTop).toBe(384);
  });

  it("hält die Vorschau im sichtbaren Teil, wenn die Maus darunter ist", () => {
    show();
    press(first(), 570);
    drag(VISIBLE.bottom + 200);
    // Sichtbar bis 999 px, gegriffen bei 10 px: 989 px sind 17:40, also die Viertelstunde 17:45.
    expect(preview()?.textContent).toContain("17:45–18:45");
  });

  it("beginnt kein Ziehen, wenn man mit gedrückter, ruhender Maus am Rad dreht", () => {
    const { onMove } = show();
    press(first(), 570);
    drag(626);
    release();
    onMove.mockClear();
    press(first(), 570);
    fireEvent.scroll(scroller());
    expect(preview()).toBeNull();
    release();
    expect(onMove).not.toHaveBeenCalled();
  });

  it("scrollt nicht, wenn man am Rand drückt und zur Seite zieht", () => {
    show();
    scroller().scrollTop = 300;
    press(first(), 995);
    drag(995, COLUMN + 10);
    expect(preview()).not.toBeNull();
    vi.advanceTimersByTime(500);
    expect(scroller().scrollTop).toBe(300);
  });

  it("scrollt mit vollem Tempo, wenn man am Rand drückt, zur Mitte und zurück zieht", () => {
    show();
    press(first(), 998);
    drag(600);
    scroller().scrollTop = 300;
    drag(VISIBLE.bottom);
    vi.advanceTimersByTime(1000);
    // 300 px in einer Sekunde, ein Bild mehr oder weniger.
    expect(scroller().scrollTop).toBeGreaterThan(580);
  });

  it("scrollt auch oben mit vollem Tempo, wenn man am Rand drückt, zur Mitte und zurück zieht", () => {
    show();
    press(first(), 102);
    drag(600);
    scroller().scrollTop = 600;
    drag(VISIBLE.top);
    vi.advanceTimersByTime(1000);
    expect(scroller().scrollTop).toBeLessThan(320);
  });

  it("scrollt auch, wenn die Maus den Rand in derselben Viertelstunde erreicht", () => {
    show();
    press(first(), 570);
    scroller().scrollTop = 300;
    drag(984);
    const before = preview()!.textContent;
    drag(996);
    expect(preview()!.textContent).toBe(before);
    vi.advanceTimersByTime(500);
    expect(scroller().scrollTop).toBeGreaterThan(310);
  });

  it("scrollt beim zweiten Ziehen nicht schneller als beim ersten", () => {
    show();
    const scrolledInOneDrag = () => {
      scroller().scrollTop = 0;
      press(first(), 570);
      drag(VISIBLE.bottom);
      vi.advanceTimersByTime(1000);
      const way = scroller().scrollTop;
      fireEvent.keyDown(window, { key: "Escape" });
      release();
      return way;
    };
    // 300 px in einer Sekunde, ein Bild mehr oder weniger.
    expect(scrolledInOneDrag()).toBeLessThan(320);
    expect(scrolledInOneDrag()).toBeLessThan(320);
  });
});

describe("Ziehen ohne gedrückte Taste", () => {
  it("endet bei der nächsten Bewegung, wenn das Loslassen verloren ging", () => {
    const { onMove } = show();
    press(first(), 570);
    drag(626);
    fireEvent.pointerMove(window, { clientX: 10, clientY: 700, buttons: 0 });
    expect(preview()).toBeNull();
    release();
    expect(onMove).not.toHaveBeenCalled();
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

describe("Mitternacht", () => {
  it("ist beim Verschieben die Grenze für das Ende: Sonst ließe sich der Termin nicht mehr ziehen", () => {
    show();
    // Das Raster ist so weit gescrollt, dass 24 Uhr (1344 px) bei 900 liegt.
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
      this: HTMLElement,
    ) {
      return this === scroller()
        ? new DOMRect(0, VISIBLE.top, 2 * COLUMN, VISIBLE.bottom - VISIBLE.top)
        : new DOMRect(0, -444, COLUMN, 0);
    });
    press(first(), -434);
    drag(950);
    expect(preview()?.textContent).toContain("23:00–24:00");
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
