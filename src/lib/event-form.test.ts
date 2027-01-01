import { describe, expect, it } from "vitest";
import {
  addMeetingNote,
  attendeeEmails,
  eventToForm,
  formToEvent,
  meetingNote,
  movePatch,
  newEventForm,
  newEventMinutes,
  organizerFor,
  removeMeetingNote,
  seriesStart,
  validateEventForm,
  withStart,
} from "./event-form";
import {
  type CalendarEvent,
  durationMinutes,
  fromLocal,
  localDiff,
  shiftLocal,
  withAllDayOf,
} from "./jscalendar";

describe("forms", () => {
  const me = { email: "jonas@weber.test", name: "Jonas" };
  it("validates title and order", () => {
    expect(validateEventForm({ ...newEventForm("2026-10-23T10:00:00"), title: "" })).toBe("title");
    expect(
      validateEventForm({ ...newEventForm("2026-10-23T10:00:00"), title: "x", endTime: "09:00" }),
    ).toBe("order");
    expect(validateEventForm({ ...newEventForm("2026-10-23T10:00:00"), title: "x" })).toBe(null);
  });
  it("writes a timed event with attendees and reads it back", () => {
    const form = {
      ...newEventForm("2026-10-23T10:00:00", 90),
      title: "Baubesprechung",
      attendees: "anna@weber.test",
      location: "Werkstatt",
    };
    const written = formToEvent(form, me);
    expect(written).toMatchObject({
      title: "Baubesprechung",
      start: "2026-10-23T10:00:00",
      timeZone: "Europe/Berlin",
      duration: "PT1H30M",
      organizerCalendarAddress: "mailto:jonas@weber.test",
    });
    const read = eventToForm(
      { ...(written as unknown as CalendarEvent), id: "x", calendarIds: {} },
      [me.email],
    );
    expect(read).toMatchObject({
      date: "2026-10-23",
      startTime: "10:00",
      endTime: "11:30",
      attendees: "anna@weber.test",
      location: "Werkstatt",
    });
  });
  it("writes an all-day event over two days", () => {
    const form = {
      ...newEventForm("2026-10-23T00:00:00"),
      title: "Urlaub",
      allDay: true,
      endDate: "2026-10-24",
    };
    expect(formToEvent(form, me)).toMatchObject({
      start: "2026-10-23T00:00:00",
      duration: "P2D",
      showWithoutTime: true,
      participants: null,
    });
  });
  it("keeps an all-day event of the expanded query all-day when saved unchanged", () => {
    // As queryEvents gets it from Stalwart: an instance in the request's zone, flag from its base.
    const instance: CalendarEvent = {
      id: "h1pnmeaaaaac",
      calendarIds: { c: true },
      title: "Betriebsausflug",
      start: "2026-11-03T00:00:00",
      timeZone: "Europe/Berlin",
      duration: "P1D",
      baseEventId: "c",
      utcStart: "2026-11-02T23:00:00Z",
      utcEnd: "2026-11-03T23:00:00Z",
    };
    const loaded = withAllDayOf(new Map([["c", { showWithoutTime: true }]]))(instance);
    const form = eventToForm(loaded, [me.email]);
    expect({ allDay: form.allDay, endDate: form.endDate }).toEqual({
      allDay: true,
      endDate: "2026-11-03",
    });
    expect(formToEvent(form, me, loaded)).toMatchObject({
      showWithoutTime: true,
      timeZone: null,
      duration: "P1D",
    });
  });
  it("keeps an all-day event one day long when saved unchanged", () => {
    // As Stalwart returns it when floating times are resolved in UTC.
    const stored: CalendarEvent = {
      id: "j",
      calendarIds: { c: true },
      title: "Betriebsausflug",
      start: "2026-10-23T00:00:00",
      showWithoutTime: true,
      duration: "P1D",
      utcStart: "2026-10-23T00:00:00Z",
      utcEnd: "2026-10-24T00:00:00Z",
    };
    const form = eventToForm(stored, [me.email]);
    expect({ date: form.date, endDate: form.endDate }).toEqual({
      date: "2026-10-23",
      endDate: "2026-10-23",
    });
    expect(formToEvent(form, me).duration).toBe("P1D");
  });
});

describe("repeating", () => {
  const me = { email: "jonas@weber.test" };
  it("writes the rule only for the series", () => {
    const form = {
      ...newEventForm("2026-10-26T08:00:00", 30),
      title: "Wochenrunde",
      recurrence: {
        repeat: "weekly",
        repeatEnd: "count",
        repeatCount: 4,
        repeatUntil: "",
      } as const,
    };
    expect(formToEvent(form, me).recurrenceRule).toEqual({
      "@type": "RecurrenceRule",
      frequency: "weekly",
      count: 4,
    });
    expect(formToEvent(form, me, undefined, false)).not.toHaveProperty("recurrenceRule");
    expect(formToEvent(newEventForm("2026-10-26T08:00:00"), me).recurrenceRule).toBeNull();
  });
  it("reads the rule from the series, not from the instance", () => {
    const series = {
      id: "c",
      calendarIds: {},
      start: "2026-10-26T08:00:00",
      timeZone: "Europe/Berlin",
      recurrenceRule: { frequency: "daily", until: "2026-11-30T23:59:59" },
    } as CalendarEvent;
    const instance = {
      ...series,
      id: "i",
      start: "2026-11-02T08:00:00",
      recurrenceRule: null,
      baseEventId: "c",
    };
    expect(eventToForm(instance, [], series).recurrence).toEqual({
      repeat: "daily",
      repeatEnd: "until",
      repeatCount: 10,
      repeatUntil: "2026-11-30",
    });
  });
  it("wants an end date not before the start", () => {
    const form = {
      ...newEventForm("2026-10-26T08:00:00"),
      title: "x",
      recurrence: {
        repeat: "daily",
        repeatEnd: "until",
        repeatCount: 10,
        repeatUntil: "2026-10-01",
      } as const,
    };
    expect(validateEventForm(form)).toBe("repeatEnd");
  });
  it("moves the series by what an instance moved", () => {
    expect(shiftLocal("2026-10-26T08:00:00", 90)).toBe("2026-10-26T09:30:00");
    expect(localDiff("2026-11-02T08:00:00", "2026-11-03T09:00:00")).toBe(1500);
    // Across the end of summer time the wall clock stays the same.
    expect(seriesStart("2026-10-19T08:00:00", "2026-11-02T08:00:00", "2026-11-02T10:00:00")).toBe(
      "2026-10-19T10:00:00",
    );
  });
});

describe("movePatch", () => {
  it("keeps the event's own zone and a minimum length", () => {
    const event = {
      id: "x",
      calendarIds: {},
      start: "2026-10-23T10:00:00",
      timeZone: "Europe/Berlin",
    } as CalendarEvent;
    expect(movePatch(event, new Date("2026-10-24T07:15:00Z"))).toEqual({
      start: "2026-10-24T09:15:00",
    });
    expect(
      movePatch(event, new Date("2026-10-24T07:15:00Z"), new Date("2026-10-24T07:20:00Z")),
    ).toEqual({
      start: "2026-10-24T09:15:00",
      duration: "PT15M",
    });
  });
  it("writes the length on the wall clock across the clock change", () => {
    const event = {
      id: "x",
      calendarIds: {},
      start: "2026-10-24T22:00:00",
      timeZone: "Europe/Berlin",
    } as CalendarEvent;
    // Saturday 22:00 to Sunday 06:00 in Berlin on 24/25 October: 9 real hours, 8 on the clock.
    expect(
      movePatch(event, new Date("2026-10-24T20:00:00Z"), new Date("2026-10-25T05:00:00Z")),
    ).toEqual({ start: "2026-10-24T22:00:00", duration: "PT8H" });
  });
  it("moves out of a zone without an IANA name into the app's: Stalwart takes only those", () => {
    const event = { id: "x", calendarIds: {}, start: "2026-12-28T12:00:00" } as CalendarEvent;
    const at = new Date("2026-12-28T09:00:00Z");
    for (const timeZone of ["Etc/GMT-15", "posixrules"]) {
      expect(movePatch({ ...event, timeZone }, at)).toEqual({
        start: "2026-12-28T10:00:00",
        timeZone: "Europe/Berlin",
      });
    }
  });
});

/**
 * utcEnd as Stalwart 0.16.27 computes it: the duration (a day as 86400 s, calcard 0.3.14
 * `as_seconds`) added to the local start on the wall clock, then resolved in the event's zone
 * (crates/groupware/src/calendar/dates.rs, expand.rs `resolve_local`).
 */
const stalwartUtcEnd = (start: string, duration: string, zone: string): string =>
  fromLocal(shiftLocal(start, durationMinutes(duration)), zone).toISOString();

describe("timed events across the clock change, saved and opened again", () => {
  const me = { email: "jonas@weber.test" };
  const reopenedEnd = (start: string, endDate: string, endTime: string) => {
    const form = { ...newEventForm(start), title: "Notdienst", endDate, endTime };
    const written = formToEvent(form, me) as { start: string; duration: string; timeZone: string };
    const stored = {
      ...(written as unknown as CalendarEvent),
      id: "x",
      calendarIds: {},
      utcStart: fromLocal(written.start, written.timeZone).toISOString(),
      utcEnd: stalwartUtcEnd(written.start, written.duration, written.timeZone),
    };
    const read = eventToForm(stored, [me.email]);
    return { duration: written.duration, end: `${read.endDate} ${read.endTime}` };
  };
  it("keeps Saturday 12:00 to Sunday 12:00 on 24/25 October one day long", () => {
    expect(reopenedEnd("2026-10-24T12:00:00", "2026-10-25", "12:00")).toEqual({
      duration: "P1D",
      end: "2026-10-25 12:00",
    });
  });
  it("keeps the end of an overnight shift on 24/25 October and 28/29 March", () => {
    expect(reopenedEnd("2026-10-24T22:00:00", "2026-10-25", "06:00").end).toBe("2026-10-25 06:00");
    expect(reopenedEnd("2026-03-28T22:00:00", "2026-03-29", "06:00").end).toBe("2026-03-29 06:00");
  });
  it("keeps the end of Saturday 12:00 to Sunday 11:30 on 24/25 October", () => {
    expect(reopenedEnd("2026-10-24T12:00:00", "2026-10-25", "11:30").end).toBe("2026-10-25 11:30");
  });
  it("writes the same durations as before away from the clock change", () => {
    const duration = (endDate: string, endTime: string) =>
      reopenedEnd("2026-10-20T10:00:00", endDate, endTime).duration;
    expect(duration("2026-10-20", "10:30")).toBe("PT30M");
    expect(duration("2026-10-21", "10:00")).toBe("P1D");
    expect(duration("2026-10-21", "12:00")).toBe("P1DT2H");
    expect(duration("2026-10-20", "10:00")).toBe("PT0S");
  });
});

describe("video meeting", () => {
  const me = { email: "jonas@weber.test" };
  const link = "https://kontext.weber.test/meet/AbCdEfGhIjKlMnOpQrSt_-";

  it("writes the link as an online place and reads it back", () => {
    const form = { ...newEventForm("2026-10-23T10:00:00"), title: "Abnahme", meeting: link };
    const written = formToEvent(form, me);
    expect(written.virtualLocations).toEqual({
      "kontext-meeting": {
        "@type": "VirtualLocation",
        name: "Videobesprechung",
        uri: link,
        features: { audio: true, video: true, screen: true },
      },
    });
    const read = eventToForm(
      { ...(written as unknown as CalendarEvent), id: "x", calendarIds: {} },
      [me.email],
    );
    expect(read.meeting).toBe(link);
  });

  it("keeps other online places and removes only its own", () => {
    const teams = { teams: { name: "Teams", uri: "https://teams.example/join/1" } };
    const existing = {
      id: "x",
      calendarIds: {},
      start: "2026-10-23T10:00:00",
      virtualLocations: { ...teams, "kontext-meeting": { uri: link } },
    } as CalendarEvent;
    const form = { ...eventToForm(existing, [me.email]), title: "Abnahme", meeting: "" };
    expect(formToEvent(form, me, existing).virtualLocations).toEqual(teams);
    const none = { ...newEventForm("2026-10-23T10:00:00"), title: "x" };
    expect(formToEvent(none, me).virtualLocations).toBeNull();
  });

  it("puts the link into the notes and takes it out again", () => {
    expect(addMeetingNote("", link)).toBe(meetingNote(link));
    const notes = addMeetingNote("Bitte Pläne mitbringen.", link);
    expect(notes).toBe(`Bitte Pläne mitbringen.\n\nVideobesprechung: ${link}`);
    expect(addMeetingNote(notes, link)).toBe(notes);
    expect(removeMeetingNote(notes, link)).toBe("Bitte Pläne mitbringen.");
  });
  it("writes whether the time counts as busy and reads it back", () => {
    const form = { ...newEventForm("2026-10-23T10:00:00"), title: "Urlaub planen" };
    expect(formToEvent(form, me).freeBusyStatus).toBe("busy");
    const free = formToEvent({ ...form, showAs: "free" }, me);
    expect(free.freeBusyStatus).toBe("free");
    const event = { id: "e", calendarIds: {}, ...free } as unknown as CalendarEvent;
    expect(eventToForm(event, []).showAs).toBe("free");
  });
  it("writes whether the event is private and reads it back", () => {
    const form = { ...newEventForm("2026-10-23T10:00:00"), title: "Arzttermin" };
    expect(formToEvent(form, me).privacy).toBe("public");
    const hidden = formToEvent({ ...form, private: true }, me);
    expect(hidden.privacy).toBe("private");
    const event = { id: "e", calendarIds: {}, ...hidden } as unknown as CalendarEvent;
    expect(eventToForm(event, []).private).toBe(true);
  });
  it("keeps an event secret (Outlook's confidential) while it stays private", () => {
    const secret = { id: "e", calendarIds: {}, start: "2026-10-23T10:00:00", privacy: "secret" };
    const form = eventToForm(secret as CalendarEvent, []);
    expect(formToEvent(form, me, secret as CalendarEvent).privacy).toBe("secret");
    expect(formToEvent({ ...form, private: false }, me, secret as CalendarEvent).privacy).toBe(
      "public",
    );
  });
});

describe("attendeeEmails", () => {
  it("reads the addresses of the chips, with or without a name", () => {
    expect(attendeeEmails('"Keller, Petra" <petra@keller.test>, anna@weber.test')).toEqual([
      "petra@keller.test",
      "anna@weber.test",
    ]);
  });
});

describe("withStart", () => {
  const form = newEventForm("2026-10-31T09:00:00", 90);

  it("moves the end with a new start time, keeping the length", () => {
    const moved = withStart(form, { startTime: "17:30" });
    expect([moved.date, moved.startTime, moved.endDate, moved.endTime]).toEqual([
      "2026-10-31",
      "17:30",
      "2026-10-31",
      "19:00",
    ]);
  });

  it("carries the end into the next day", () => {
    const moved = withStart(form, { startTime: "23:30" });
    expect([moved.endDate, moved.endTime]).toEqual(["2026-11-01", "01:00"]);
  });

  it("moves the end with a new date", () => {
    const moved = withStart(form, { date: "2026-11-02" });
    expect([moved.endDate, moved.endTime]).toEqual(["2026-11-02", "10:30"]);
  });

  it("keeps the days of an all-day event", () => {
    const allDay = { ...form, allDay: true, endDate: "2026-11-01" };
    expect(withStart(allDay, { date: "2026-11-05" }).endDate).toBe("2026-11-06");
  });

  it("gives an hour when the end was not after the start", () => {
    const broken = { ...form, endTime: "08:00" };
    expect(withStart(broken, { startTime: "17:30" }).endTime).toBe("18:30");
  });

  it("moves the end once a cleared start is whole again", () => {
    const cleared = withStart(form, { date: "" });
    const moved = withStart(cleared, { date: "2026-11-02" }, "2026-10-31T09:00");
    expect([moved.endDate, moved.endTime]).toEqual(["2026-11-02", "10:30"]);
    const time = withStart(
      withStart(form, { startTime: "" }),
      { startTime: "17:30" },
      "2026-10-31T09:00",
    );
    expect([time.endDate, time.endTime]).toEqual(["2026-10-31", "19:00"]);
  });

  it("changes only the start while a field is empty", () => {
    const moved = withStart(form, { startTime: "" });
    expect([moved.startTime, moved.endTime]).toEqual(["", "10:30"]);
  });
});

describe("reminder", () => {
  const me = { email: "jonas@weber.test" };
  const form = { ...newEventForm("2026-10-23T10:00:00"), title: "Wartung Heizung" };

  it("gives a new appointment a notice 15 minutes ahead, as before", () => {
    expect(form.reminder).toEqual({ minutes: 15, action: "display" });
    expect(formToEvent(form, me).alerts).toEqual({
      reminder: {
        "@type": "Alert",
        trigger: { "@type": "OffsetTrigger", offset: "-PT15M", relativeTo: "start" },
        action: "display",
      },
    });
  });

  it("writes a reminder by mail a day ahead and reads it back", () => {
    const written = formToEvent({ ...form, reminder: { minutes: 1440, action: "email" } }, me);
    const event = { id: "e", calendarIds: {}, ...written } as unknown as CalendarEvent;
    expect(eventToForm(event, []).reminder).toEqual({ minutes: 1440, action: "email" });
  });

  it("removes it for none and leaves alerts it cannot show alone", () => {
    expect(formToEvent({ ...form, reminder: null }, me).alerts).toBeNull();
    expect("alerts" in formToEvent({ ...form, reminder: "kept" }, me)).toBe(false);
  });
});

describe("who invites", () => {
  const info = { isPersonal: false, isOwner: true, ownerEmail: "info@weber.test" };
  const colleague = { isPersonal: false, isOwner: false, ownerEmail: "anna@weber.test" };
  const own = { isPersonal: true, isOwner: true, ownerEmail: "jonas@weber.test" };
  const me = "jonas@weber.test";

  it("invites as the shared mailbox from its calendar, otherwise as the user", () => {
    expect(organizerFor(undefined, info, me)).toBe("info@weber.test");
    expect(organizerFor(undefined, own, me)).toBe(me);
    expect(organizerFor(undefined, colleague, me)).toBe(me);
    expect(organizerFor(undefined, undefined, me)).toBe(me);
  });

  it("keeps the organizer an event has", () => {
    const event = { organizerCalendarAddress: "mailto:jonas@weber.test" };
    expect(organizerFor(event, info, me)).toBe(me);
    expect(organizerFor({ organizerCalendarAddress: undefined }, info, me)).toBe("info@weber.test");
  });

  it("lists the organizer once, also when the form names it as attendee", () => {
    const form = {
      ...newEventForm("2026-10-23T10:00:00"),
      title: "Kundentermin",
      attendees: "info@weber.test, kunde@example.test",
    };
    const written = formToEvent(form, { email: "info@weber.test" });
    expect(written.organizerCalendarAddress).toBe("mailto:info@weber.test");
    expect(
      Object.values(written.participants as Record<string, { calendarAddress: string }>).map(
        (participant) => participant.calendarAddress,
      ),
    ).toEqual(["mailto:info@weber.test", "mailto:kunde@example.test"]);
  });

  // Jonas changes an appointment Anna organizes in her calendar; she said "maybe" herself.
  it("leaves the kept organizer's name and answer as they are", () => {
    const event = {
      id: "e1",
      accountId: "anna",
      calendarIds: { "1": true },
      title: "Abnahme",
      start: "2026-10-23T10:00:00",
      timeZone: "Europe/Berlin",
      duration: "PT1H",
      organizerCalendarAddress: "mailto:anna@weber.test",
      participants: {
        p1: {
          "@type": "Participant",
          name: "Anna Weber",
          calendarAddress: "mailto:anna@weber.test",
          roles: { owner: true, attendee: true },
          participationStatus: "tentative",
        },
        p2: {
          "@type": "Participant",
          calendarAddress: "mailto:kunde@example.test",
          roles: { attendee: true },
          participationStatus: "accepted",
        },
      },
    } as unknown as CalendarEvent;
    const form = eventToForm(event, ["anna@weber.test"]);
    const written = formToEvent(form, { email: "anna@weber.test" }, event);
    expect((written.participants as Record<string, unknown>).p1).toMatchObject({
      name: "Anna Weber",
      participationStatus: "tentative",
    });
  });

  it("trennt Räume und Geräte von Personen und setzt kind nach RFC 8984", () => {
    const form = {
      ...newEventForm("2026-10-23T10:00:00"),
      title: "Teambesprechung",
      attendees: "anna@weber.test",
      resources: "raum1@weber.test, beamer@weber.test",
    };
    const written = formToEvent(form, { email: "jonas@weber.test" }, undefined, true, {
      "raum1@weber.test": "location",
      "beamer@weber.test": "resource",
    });
    const participants = Object.values(
      written.participants as Record<string, { calendarAddress: string; kind?: string }>,
    );
    expect(participants.find((p) => p.calendarAddress === "mailto:raum1@weber.test")?.kind).toBe(
      "location",
    );
    expect(participants.find((p) => p.calendarAddress === "mailto:beamer@weber.test")?.kind).toBe(
      "resource",
    );
    const back = eventToForm(
      {
        id: "e2",
        calendarIds: { "1": true },
        start: "2026-10-23T10:00:00",
        duration: "PT1H",
        participants: written.participants as CalendarEvent["participants"],
      },
      ["jonas@weber.test"],
    );
    expect(back.attendees).toBe("anna@weber.test");
    expect(back.resources).toBe("raum1@weber.test, beamer@weber.test");
  });

  it("behält kind resource eines bestehenden Geräts, auch wenn resourceKinds noch leer ist", () => {
    const existing: CalendarEvent = {
      id: "e3",
      calendarIds: { "1": true },
      start: "2026-10-23T10:00:00",
      duration: "PT1H",
      participants: {
        organizer: {
          calendarAddress: "mailto:jonas@weber.test",
          roles: { owner: true, attendee: true },
          participationStatus: "accepted",
        },
        a0: {
          calendarAddress: "mailto:beamer@weber.test",
          kind: "resource",
          roles: { attendee: true },
          participationStatus: "accepted",
        },
      },
    };
    const form = eventToForm(existing, ["jonas@weber.test"]);
    const written = formToEvent(form, { email: "jonas@weber.test" }, existing, true, {});
    const participants = Object.values(
      written.participants as Record<string, { calendarAddress: string; kind?: string }>,
    );
    expect(participants.find((p) => p.calendarAddress === "mailto:beamer@weber.test")?.kind).toBe(
      "resource",
    );
  });
});

// Ein Termin aus der Zeit vor Stalwart 1.4, wie 1.4.0 ihn zurückgibt (am echten Server gesehen).
it("behält die eigene Antwort des Organisators, den Stalwart 1.4 mit isOwner nennt", () => {
  const me = { email: "jonas@weber.test" };
  const existing: CalendarEvent = {
    id: "j",
    calendarIds: { c: true },
    start: "2027-02-01T10:00:00",
    timeZone: "Europe/Berlin",
    duration: "PT1H",
    organizerCalendarAddress: "mailto:jonas@weber.test",
    participants: {
      organizer: {
        calendarAddress: "mailto:jonas@weber.test",
        isOwner: true,
        roles: { attendee: true },
        participationStatus: "tentative",
      },
      a0: { calendarAddress: "mailto:anna@weber.test", roles: { attendee: true } },
    },
  };
  const written = formToEvent(eventToForm(existing, [me.email]), me, existing);
  expect(written.participants).toMatchObject({ organizer: { participationStatus: "tentative" } });
});

// Notes in HTML, such as a Teams invitation from Outlook (#575): the form shows their text; saved
// unchanged they stay HTML, changed they become text.
describe("notes in HTML", () => {
  const me = { email: "jonas@weber.test", name: "Jonas" };
  const stored: CalendarEvent = {
    id: "t",
    calendarIds: { c: true },
    title: "Abstimmung",
    start: "2026-10-23T11:00:00",
    timeZone: "Europe/Berlin",
    duration: "PT45M",
    description:
      '<div>Besprechung: <a href="https://teams.microsoft.com/l/meetup-join/19">Jetzt beitreten</a></div>',
    descriptionContentType: "text/html",
  };

  it("shows the text with the link's target in the form", () => {
    expect(eventToForm(stored, [me.email]).description).toBe(
      "Besprechung: Jetzt beitreten <https://teams.microsoft.com/l/meetup-join/19>",
    );
  });

  it("keeps the HTML when only the title changes", () => {
    const form = { ...eventToForm(stored, [me.email]), title: "Abstimmung Elektro" };
    expect(formToEvent(form, me, stored)).toMatchObject({
      title: "Abstimmung Elektro",
      description: stored.description,
      descriptionContentType: "text/html",
    });
  });

  it("writes changed notes as text", () => {
    const form = eventToForm(stored, [me.email]);
    const changed = { ...form, description: `${form.description}\nKennung: Xa7Lq2` };
    expect(formToEvent(changed, me, stored)).toMatchObject({
      description:
        "Besprechung: Jetzt beitreten <https://teams.microsoft.com/l/meetup-join/19>\nKennung: Xa7Lq2",
      descriptionContentType: "text/plain",
    });
  });
});

describe("newEventMinutes", () => {
  it("lasts until the end of a range pulled open in the grid", () => {
    expect(newEventMinutes("2026-10-23T10:00:00", "2026-10-23T11:30")).toBe(90);
    expect(newEventMinutes("2026-10-23T23:00:00", "2026-10-24T00:00")).toBe(60);
  });
  it("lasts an hour without an end, or with one not after the start", () => {
    expect(newEventMinutes("2026-10-23T10:00:00")).toBe(60);
    expect(newEventMinutes("2026-10-23T10:00:00", "2026-10-23T10:00")).toBe(60);
    expect(newEventMinutes("2026-10-23T10:00:00", "2026-10-23T09:00")).toBe(60);
  });
  it("ends at the row it was pulled to on the day the clocks go back", () => {
    const form = newEventForm(
      "2026-10-25T01:00:00",
      newEventMinutes("2026-10-25T01:00:00", "2026-10-25T04:00"),
    );
    expect(form.endTime).toBe("04:00");
  });
});
