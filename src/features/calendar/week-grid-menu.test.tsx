import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import type { CalendarRef } from "./queries";
import { WeekGrid } from "./week-grid";

vi.mock("./mutations", () => ({
  useEventMutations: () => ({
    respond: { mutateAsync: vi.fn() },
    remove: { mutateAsync: vi.fn() },
  }),
}));
vi.mock("./split-series", () => ({ useSplitSeries: () => ({ endBeforeDate: vi.fn() }) }));
const state = vi.hoisted(() => ({ calendars: [] as unknown[] }));
vi.mock("./queries", async (actual) => ({
  ...(await actual<object>()),
  useCalendarRefs: () => ({ calendars: state.calendars, isPending: false }),
  useMyAddresses: () => ["jonas@weber.test"],
  useSeries: () => ({ data: undefined, isPending: false }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
// Der Dialog der Aufgabe mit einem Feld, in das man klickt; ein Portal wie in ui/dialog.tsx, aus dem
// React die Ereignisse trotzdem im Baum der Komponenten weiterreicht.
vi.mock("../tasks/task-dialog", async () => {
  const { createPortal } = await import("react-dom");
  return {
    TaskDialog: ({ starts }: { starts: { title: string }[] }) =>
      createPortal(
        <div role="dialog">
          <input aria-label="Titel der Aufgabe" defaultValue={starts[0]?.title} />
        </div>,
        document.body,
      ),
  };
});
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, params, ...rest }: Record<string, unknown>) => (
    <a {...rest}>{children as never}</a>
  ),
  useNavigate: () => vi.fn(),
}));

// jsdom kennt elementsFromPoint nicht; unter dem modalen Dialog trifft der Zeiger keine Tagesspalte.
const elementsFromPoint = document.elementsFromPoint;
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  document.elementsFromPoint = elementsFromPoint;
});

const own = {
  key: "a:c1",
  accountId: "a",
  isPersonal: true,
  isOwner: true,
  owner: "Jonas",
  ownerEmail: "jonas@weber.test",
  name: "Mein Kalender",
  color: "#000",
  calendar: { id: "c1", name: "Mein Kalender" },
  mayWrite: true,
  visible: true,
} as CalendarRef;

const meeting: CalendarEvent = {
  id: "e1",
  accountId: "a",
  calendarIds: { c1: true },
  title: "Baubesprechung",
  start: "2026-12-14T10:00:00",
  duration: "PT1H",
} as CalendarEvent;

describe("die Aufgabe aus dem Menü eines verschiebbaren Termins", () => {
  it("bleibt offen und verschiebt nichts, wenn man im Dialog die Maus beim Klicken etwas bewegt", async () => {
    state.calendars = [own];
    // Unter dem modalen Dialog trifft der Zeiger keine Tagesspalte (pointer-events: none).
    document.elementsFromPoint = () => [];
    const onMove = vi.fn();
    render(
      <WeekGrid
        days={["2026-12-14"]}
        events={[meeting]}
        isInvitation={() => false}
        canMove={() => true}
        onMove={onMove}
      />,
    );
    fireEvent.contextMenu(screen.getByText("Baubesprechung"), { clientX: 120, clientY: 80 });
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Aufgabe zum Termin" }));
    });
    const field = screen.getByRole("textbox", { name: "Titel der Aufgabe" });

    // Ins Feld klicken und dabei ein paar Pixel ziehen, etwa um Text zu markieren.
    fireEvent.pointerDown(field, { button: 0, pointerType: "mouse", clientX: 300, clientY: 300 });
    act(() => {
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: 340, clientY: 300 }));
    });

    expect(screen.queryByRole("dialog")).not.toBeNull();
    act(() => {
      window.dispatchEvent(new MouseEvent("pointerup", { clientX: 340, clientY: 300 }));
    });
    expect(onMove).not.toHaveBeenCalled();
  });
});
