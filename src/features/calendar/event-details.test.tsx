import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import { EventDetails } from "./event-details";

// Ein Termin ohne Aktionen: Hier geht es nur um das, was die Ansicht zeigt.
vi.mock("./event-actions", () => ({ useEventActions: () => ({ calendars: [] }) }));
// Die gefalteten Notizen messen sich mit dem ResizeObserver, den jsdom nicht hat.
vi.mock("./collapsed-notes", () => ({ CollapsedNotes: () => null }));

afterEach(cleanup);

const person = (name: string, participationStatus?: string) => ({ name, participationStatus });

/** Die Teilnehmerliste, je Zeile „Name · Wort“. */
const peopleOf = (event: Partial<CalendarEvent>) => {
  render(
    <EventDetails
      event={{ id: "e", calendarIds: {}, start: "2026-11-05T10:00:00", ...event }}
      series={undefined}
      onEdit={vi.fn()}
      onDuplicate={vi.fn()}
      onDone={vi.fn()}
    />,
  );
  return Array.from(screen.getByRole("list").querySelectorAll("li"), (li) =>
    Array.from(li.children, (part) => part.textContent).join(" · "),
  );
};

describe("EventDetails: Teilnehmer", () => {
  it("nennt den Status jedes Teilnehmers in Worten", () => {
    const participants = {
      a: person("Anna", "accepted"),
      b: person("Ben", "declined"),
      c: person("Cem", "tentative"),
      d: person("Dora", "needs-action"),
      e: person("Elif", "delegated"),
      f: person("Finn", "x-later"),
      g: person("Gül", "constructor"),
      h: person("Hugo"),
    } as CalendarEvent["participants"];
    expect(peopleOf({ participants })).toEqual([
      "Anna · zugesagt",
      "Ben · abgesagt",
      "Cem · vielleicht",
      "Dora · offen",
      "Elif · delegiert",
      "Finn · offen",
      "Gül · offen",
      "Hugo · offen",
    ]);
  });

  it("nennt den Organisator ohne eigenen Status als solchen, sonst seinen Status", () => {
    const petra = { name: "Petra", calendarAddress: "mailto:Petra@keller.test" };
    const jonas = { name: "Jonas", calendarAddress: "mailto:jonas@weber.test" };
    const organizerCalendarAddress = "mailto:petra@keller.test";
    expect(peopleOf({ organizerCalendarAddress, participants: { petra, jonas } })).toEqual([
      "Petra · Organisator",
      "Jonas · offen",
    ]);
    cleanup();
    const coming = { ...petra, participationStatus: "accepted" as const };
    expect(peopleOf({ organizerCalendarAddress, participants: { petra: coming } })).toEqual([
      "Petra · zugesagt",
    ]);
  });
});
