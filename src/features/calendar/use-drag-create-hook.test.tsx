import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewSlot, useDragCreate } from "./use-drag-create";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const opened = vi.fn();
const renders = vi.fn();
/** Ohne Scrollbereich: Mitscrollen prüft week-grid-drag.test.tsx. */
const NO_SCROLLER = { current: null };
const Column = () => {
  const { slot, handlers } = useDragCreate(60, NO_SCROLLER);
  renders(slot);
  return (
    <div data-testid="column" {...handlers("2026-12-22")}>
      <a data-new-slot data-testid="hour" href="/calendar?event=new" onClick={opened}>
        10:00
      </a>
    </div>
  );
};

const mouse = (clientY: number) => ({ button: 0, pointerType: "mouse", clientX: 10, clientY });

describe("useDragCreate", () => {
  it("opens only the span pulled open within one hour, not the hour's link", () => {
    const { getByTestId } = render(<Column />);
    const hour = getByTestId("hour");
    fireEvent.pointerDown(hour, mouse(605));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 10, clientY: 640 });
    fireEvent.click(hour);

    expect(opened).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
    const { search } = navigate.mock.calls[0]![0] as { search: (prev: object) => object };
    expect(search({ view: "day" })).toEqual({
      view: "day",
      date: "2026-12-22",
      event: "new",
      start: "2026-12-22T10:00",
      end: "2026-12-22T10:45",
    });
  });

  it("leaves a click without pulling to the hour's link", () => {
    const { getByTestId } = render(<Column />);
    const hour = getByTestId("hour");
    fireEvent.pointerDown(hour, mouse(605));
    fireEvent.pointerMove(window, { clientX: 11, clientY: 606, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 11, clientY: 606 });
    fireEvent.click(hour);

    expect(opened).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("bricht mit Escape ab: kein neuer Termin, auch der Klick danach öffnet die Stunde nicht", () => {
    const { getByTestId } = render(<Column />);
    const hour = getByTestId("hour");
    fireEvent.pointerDown(hour, mouse(605));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(renders).toHaveBeenLastCalledWith(null);
    fireEvent.pointerUp(window, { clientX: 10, clientY: 640 });
    fireEvent.click(hour);

    expect(navigate).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
  });

  it("lässt Escape beim Aufziehen nichts anderes schließen", () => {
    const { getByTestId } = render(<Column />);
    const elsewhere = vi.fn();
    document.addEventListener("keydown", elsewhere, true);
    fireEvent.pointerDown(getByTestId("hour"), mouse(605));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    fireEvent.keyDown(document.body, { key: "Escape" });
    document.removeEventListener("keydown", elsewhere, true);

    expect(renders).toHaveBeenLastCalledWith(null);
    expect(elsewhere).not.toHaveBeenCalled();
  });

  it("legt keinen Termin an, wenn der Browser das Ziehen abbricht", () => {
    const { getByTestId } = render(<Column />);
    fireEvent.pointerDown(getByTestId("hour"), mouse(605));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    fireEvent.pointerCancel(window);

    expect(navigate).not.toHaveBeenCalled();
    expect(renders).toHaveBeenLastCalledWith(null);
  });

  it("zieht nur mit der Maus auf, nicht mit Stift oder Finger", () => {
    const { getByTestId } = render(<Column />);
    fireEvent.pointerDown(getByTestId("hour"), { ...mouse(605), pointerType: "pen" });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 10, clientY: 640 });

    expect(navigate).not.toHaveBeenCalled();
  });

  it("fokussiert die gedrückte Stunde, damit der Fokus nach dem Dialog dorthin zurückkehrt", () => {
    render(<Column />);
    fireEvent.pointerDown(screen.getByTestId("hour"), mouse(605));

    expect(document.activeElement).toBe(screen.getByTestId("hour"));
  });

  it("zeichnet nur neu, wenn sich der Zeitraum ändert, nicht bei jeder Bewegung", () => {
    const { getByTestId } = render(<Column />);
    fireEvent.pointerDown(getByTestId("hour"), mouse(605));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    const before = renders.mock.calls.length;
    // Innerhalb derselben Viertelstunde (10:30–10:45).
    fireEvent.pointerMove(window, { clientX: 10, clientY: 641, buttons: 1 });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 643, buttons: 1 });

    expect(renders).toHaveBeenCalledTimes(before);
  });

  it("zieht weiter nach unten, auch wenn der Beginn gleich bleibt", () => {
    const { getByTestId } = render(<Column />);
    fireEvent.pointerDown(getByTestId("hour"), mouse(605));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640, buttons: 1 });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 700, buttons: 1 });
    fireEvent.pointerUp(window, { clientX: 10, clientY: 700 });

    const { search } = navigate.mock.calls[0]![0] as { search: (prev: object) => object };
    expect(search({})).toMatchObject({ start: "2026-12-22T10:00", end: "2026-12-22T11:45" });
  });
});

describe("NewSlot", () => {
  it("ist bei einer Viertelstunde so hoch wie die Zeile mit der Zeit, bei einer Stunde so hoch wie sie", () => {
    const { rerender } = render(
      <NewSlot slot={{ day: "2026-12-22", top: 600, height: 15 }} hourHeight={56} />,
    );
    expect(screen.getByTestId("new-slot-preview").style.height).toBe("20px");
    rerender(<NewSlot slot={{ day: "2026-12-22", top: 600, height: 60 }} hourHeight={56} />);
    expect(screen.getByTestId("new-slot-preview").style.height).toBe("53px");
  });
});
