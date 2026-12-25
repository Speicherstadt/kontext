import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import { EventLink } from "./event-link";
import { flushDeletions } from "./pending-delete";
import type { CalendarRef } from "./queries";

// Die Mutationen des Servers: Antworten, Löschen und das Ende einer Serie gelingen.
const respond = vi.hoisted(() => vi.fn(async () => undefined));
const remove = vi.hoisted(() => vi.fn(async () => undefined));
const deleteFollowing = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./mutations", () => ({
  useEventMutations: () => ({ respond: { mutateAsync: respond }, remove: { mutateAsync: remove } }),
}));
vi.mock("./split-series", () => ({ useSplitSeries: () => ({ deleteFollowing }) }));

// Die Kalender und die Serie, die der Test gerade braucht.
const state = vi.hoisted(() => ({
  calendars: [] as unknown[],
  series: undefined as unknown,
}));
vi.mock("./queries", async (actual) => ({
  ...(await actual<object>()),
  useCalendarRefs: () => ({ calendars: state.calendars, isPending: false }),
  useMyAddresses: () => ["jonas@weber.test"],
  useSeries: () => ({ data: state.series, isPending: false }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ show: vi.fn(() => () => undefined) }),
}));
// Der Dialog der Aufgabe zeigt nur, wofür er offen ist.
vi.mock("../tasks/task-dialog", () => ({
  TaskDialog: ({ starts }: { starts: { title: string }[] }) => (
    <div role="dialog">Aufgabe: {starts.map((start) => start.title).join()}</div>
  ),
}));
// Ein Link ohne Router, mit seiner Suche zum Nachsehen; was er öffnet, prüft die E2E
// (e2e/calendar-menu.spec.ts).
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, params, ...rest }: Record<string, unknown>) => (
    <a
      data-search={JSON.stringify(
        typeof search === "function" ? (search as (prev: object) => object)({}) : search,
      )}
      {...rest}
    >
      {children as never}
    </a>
  ),
}));

afterEach(async () => {
  await flushDeletions();
  cleanup();
  vi.clearAllMocks();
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

// Der Kalender einer Kollegin, freigegeben zum Lesen.
const annas = {
  ...own,
  key: "b:c2",
  accountId: "b",
  isPersonal: false,
  isOwner: false,
  owner: "Anna",
  ownerEmail: "anna@weber.test",
  name: "Anna",
  calendar: { id: "c2", name: "Anna" },
  mayWrite: false,
} as CalendarRef;

const meeting = (more: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: "e1",
  accountId: "a",
  calendarIds: { c1: true },
  title: "Baubesprechung",
  start: "2026-12-14T10:00:00",
  duration: "PT1H",
  ...more,
});

// Der zweite Termin einer wöchentlichen Serie, die am 7. Dezember begann.
const series = meeting({
  id: "s1",
  title: "Wochenrunde",
  start: "2026-12-07T09:00:00",
  recurrenceRule: { frequency: "weekly" },
});
const second = meeting({
  id: "s1-2",
  title: "Wochenrunde",
  start: "2026-12-14T09:00:00",
  baseEventId: "s1",
  recurrenceId: "2026-12-14T09:00:00",
});

const shown = (event: CalendarEvent, calendars: CalendarRef[] = [own]) => {
  state.calendars = calendars;
  render(
    <EventLink event={event}>
      <span>{event.title || "Privat"}</span>
    </EventLink>,
  );
};

// Alle Einträge des Menüs, auch die Antworten (menuitemradio), in ihrer Reihenfolge.
const items = () =>
  Array.from(document.querySelectorAll('[role="menu"] [role^="menuitem"]'), (item) =>
    item.textContent?.trim(),
  );

const openOn = (name: string) => {
  fireEvent.contextMenu(screen.getByText(name), { clientX: 120, clientY: 80 });
  return items();
};

const searchOf = (name: string) =>
  JSON.parse(
    screen.getByRole("menuitem", { name }).closest("a")?.getAttribute("data-search") ?? "{}",
  );

describe("an appointment's menu", () => {
  it("offers what the appointment's pane offers for one's own appointment", () => {
    shown(meeting());

    expect(openOn("Baubesprechung")).toEqual([
      "Öffnen",
      "Bearbeiten",
      "Duplizieren",
      "Aufgabe zum Termin",
      "Termin löschen",
    ]);
    expect(searchOf("Öffnen")).toEqual({ event: "e1", account: "a" });
    expect(searchOf("Bearbeiten")).toEqual({ event: "e1", account: "a", editor: "edit" });
    expect(searchOf("Duplizieren")).toEqual({ event: "e1", account: "a", editor: "copy" });
  });

  it("deletes a single appointment without asking", async () => {
    shown(meeting());
    openOn("Baubesprechung");

    fireEvent.click(screen.getByRole("menuitem", { name: "Termin löschen" }));

    await flushDeletions();
    expect(remove).toHaveBeenCalledWith({ event: meeting() });
  });

  it("deletes one date, the following ones or the whole series", async () => {
    state.series = series;
    shown(second);
    expect(openOn("Wochenrunde")).toEqual([
      "Öffnen",
      "Bearbeiten",
      "Duplizieren",
      "Aufgabe zum Termin",
      "Löschen",
    ]);

    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    const sub = await screen.findByRole("menu", { name: "Löschen" });
    expect(
      Array.from(sub.querySelectorAll('[role="menuitem"]'), (item) => item.textContent),
    ).toEqual(["Nur diesen Termin löschen", "Diesen und alle folgenden löschen", "Serie löschen"]);

    fireEvent.click(screen.getByRole("menuitem", { name: "Diesen und alle folgenden löschen" }));
    await flushDeletions();
    expect(deleteFollowing).toHaveBeenCalledWith(second);
  });

  it("offers no 'following' on the first date of a series, as the pane does", async () => {
    state.series = series;
    shown({ ...second, start: series.start, recurrenceId: series.start });
    openOn("Wochenrunde");

    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    const sub = await screen.findByRole("menu", { name: "Löschen" });

    expect(
      Array.from(sub.querySelectorAll('[role="menuitem"]'), (item) => item.textContent),
    ).toEqual(["Nur diesen Termin löschen", "Serie löschen"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Serie löschen" }));
    await flushDeletions();
    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });

  it("answers an invitation and marks the answer given", async () => {
    const invitation = meeting({
      organizerCalendarAddress: "mailto:anna@weber.test",
      participants: {
        anna: { email: "anna@weber.test", participationStatus: "accepted" },
        jonas: { email: "jonas@weber.test", participationStatus: "tentative" },
      },
    } as Partial<CalendarEvent>);
    shown(invitation);

    // Eine Einladung wird beantwortet, nicht bearbeitet.
    expect(openOn("Baubesprechung")).toEqual([
      "Öffnen",
      "Duplizieren",
      "Zusagen",
      "Vielleicht",
      "Absagen",
      "Aufgabe zum Termin",
      "Termin löschen",
    ]);
    expect(
      screen.getByRole("menuitemradio", { name: "Vielleicht" }).getAttribute("aria-checked"),
    ).toBe("true");

    // Die Antworten sind eine Gruppe mit Namen, wie im Fenster.
    expect(screen.getByRole("group", { name: "Antwort" })).not.toBeNull();

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Zusagen" }));

    await waitFor(() =>
      expect(respond).toHaveBeenCalledWith({
        event: invitation,
        participantId: "jonas",
        status: "accepted",
      }),
    );
  });

  it("answers nothing for a colleague and deletes nothing in a calendar one may only read", () => {
    // Anna hat Jonas eingeladen; der Termin liegt in ihrem Kalender, den Jonas nur lesen darf.
    shown(
      meeting({
        accountId: "b",
        calendarIds: { c2: true },
        organizerCalendarAddress: "mailto:anna@weber.test",
        participants: {
          anna: { email: "anna@weber.test", participationStatus: "accepted" },
          jonas: { email: "jonas@weber.test", participationStatus: "needs-action" },
        },
      } as Partial<CalendarEvent>),
      [own, annas],
    );

    expect(openOn("Baubesprechung")).toEqual(["Öffnen", "Duplizieren", "Aufgabe zum Termin"]);
  });

  it("offers the organizer no answer to his own invitation", () => {
    shown(
      meeting({
        organizerCalendarAddress: "mailto:jonas@weber.test",
        participants: {
          jonas: { email: "jonas@weber.test", participationStatus: "accepted" },
          anna: { email: "anna@weber.test", participationStatus: "needs-action" },
        },
      } as Partial<CalendarEvent>),
    );

    expect(openOn("Baubesprechung")).toEqual([
      "Öffnen",
      "Bearbeiten",
      "Duplizieren",
      "Aufgabe zum Termin",
      "Termin löschen",
    ]);
  });

  it("only opens a colleague's private appointment", () => {
    shown(meeting({ accountId: "b", calendarIds: { c2: true }, title: "", privacy: "private" }), [
      own,
      annas,
    ]);

    expect(openOn("Privat")).toEqual(["Öffnen"]);
  });

  it("keeps the dialog for a task after the menu has gone", async () => {
    shown(meeting());
    openOn("Baubesprechung");

    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Aufgabe zum Termin" }));
    });

    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog").textContent).toBe("Aufgabe: Baubesprechung");
  });

  it("leaves a birthday to the browser's menu", () => {
    state.calendars = [own];
    render(
      <EventLink event={{ ...meeting(), contact: { id: "k1", accountId: "a" } } as CalendarEvent}>
        <span>Geburtstag</span>
      </EventLink>,
    );

    expect(openOn("Geburtstag")).toEqual([]);
  });
});
