import { describe, expect, it } from "vitest";
import type { CalendarEvent, Participant } from "@/lib/jscalendar";
import { type CalendarRef, isInvitation } from "./queries";

const calendars = [
  { accountId: "a", isPersonal: true, calendar: { id: "c1" } },
  { accountId: "b", isPersonal: false, calendar: { id: "c1" } },
] as CalendarRef[];
const mine = ["jonas@weber.test"];

const invitation = (
  status: string | undefined,
  over: Partial<CalendarEvent> = {},
): CalendarEvent => ({
  id: "e",
  accountId: "a",
  calendarIds: { c1: true },
  title: "Baubesprechung",
  start: "2026-11-05T10:00:00",
  organizerCalendarAddress: "mailto:petra@keller.test",
  participants: {
    petra: { calendarAddress: "mailto:petra@keller.test" },
    jonas: {
      calendarAddress: "mailto:Jonas@weber.test",
      participationStatus: status as Participant["participationStatus"],
    },
  },
  ...over,
});

describe("isInvitation", () => {
  // Ohne Angabe gilt „needs-action“ (RFC 8984 §4.4.6), ein unbekannter Wert ebenso (RFC 5545 §3.2.12).
  it.each(["needs-action", undefined, "x-later", "constructor", "__proto__"])(
    "ist offen beim Status „%s“",
    (status) => {
      expect(isInvitation(calendars, invitation(status), mine)).toBe(true);
    },
  );

  it.each(["accepted", "declined", "tentative", "delegated"])(
    "ist beantwortet beim Status „%s“",
    (status) => {
      expect(isInvitation(calendars, invitation(status), mine)).toBe(false);
    },
  );

  it.each([undefined, "x-later"])("ist beim Status „%s“ nur die eigene Einladung", (status) => {
    const open = (over: Partial<CalendarEvent>, addresses = mine) =>
      isInvitation(calendars, invitation(status, over), addresses);
    // Selbst eingeladen, ein Termin ohne Organisator, ohne Teilnehmer, ohne den Nutzer.
    expect(open({ organizerCalendarAddress: "mailto:jonas@weber.test" })).toBe(false);
    expect(open({ organizerCalendarAddress: undefined })).toBe(false);
    expect(open({ participants: undefined })).toBe(false);
    expect(open({}, ["anna@weber.test"])).toBe(false);
    // Der geteilte Kalender einer Kollegin.
    expect(open({ accountId: "b" })).toBe(false);
  });

  // Mit der Absage nimmt Stalwart die Teilnehmer aus deren Mail (scheduling/inbound.rs), und dort
  // dürfen sie ohne PARTSTAT stehen (Beispiel in RFC 5546 §4.2.9).
  it("ist nach der Absage durch den Organisator nicht mehr offen", () => {
    expect(isInvitation(calendars, invitation(undefined, { status: "cancelled" }), mine)).toBe(
      false,
    );
    expect(isInvitation(calendars, invitation(undefined, { status: "confirmed" }), mine)).toBe(
      true,
    );
  });
});
