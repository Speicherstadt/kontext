import { describe, expect, it } from "vitest";
import type { CalendarEvent } from "@/lib/jscalendar";
import { busyDays } from "./busy-days";

const event = (start: string, duration: string, more: Partial<CalendarEvent> = {}) =>
  ({
    id: start,
    "@type": "Event",
    title: "Termin",
    calendarIds: { a: true },
    timeZone: "Europe/Berlin",
    start,
    duration,
    ...more,
  }) as CalendarEvent;
const DAYS = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22"];

describe("busyDays", () => {
  it("nennt jeden Tag, den ein Termin berührt", () => {
    expect([...busyDays(DAYS, [event("2026-10-20T22:00:00", "PT4H")])]).toEqual([
      "2026-10-20",
      "2026-10-21",
    ]);
  });

  it("lässt den Tag weg, an dessen Anfang ein Termin endet", () => {
    const allDay = { showWithoutTime: true, timeZone: null };
    expect([
      ...busyDays(DAYS, [
        event("2026-10-19T22:00:00", "PT2H"),
        event("2026-10-21T00:00:00", "P1D", allDay),
      ]),
    ]).toEqual(["2026-10-19", "2026-10-21"]);
  });

  it("ist ohne Termine leer", () => {
    expect(busyDays(DAYS, []).size).toBe(0);
  });
});
