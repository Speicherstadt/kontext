import { describe, expect, it } from "vitest";
import { applyPatch, toCalendarFile, toICalendar } from "./itip";
import type { CalendarEvent } from "./jscalendar";

const NOW = new Date("2026-10-27T12:00:00Z");

const meeting: CalendarEvent = {
  id: "e1",
  uid: "4f1c-abnahme",
  sequence: 2,
  calendarIds: { b: true },
  title: "Abnahme Bad, Hoffmann",
  description: "Bitte Fliesenmuster mitbringen.\nZweite Zeile",
  start: "2026-11-20T15:00:00",
  timeZone: "Europe/Berlin",
  duration: "PT1H30M",
  locations: { l: { name: "Hauptstraße 41; Ettlingen" } },
  virtualLocations: {
    v: { name: "Videobesprechung", uri: "https://kontext.firma.de/meet/abcdefghijklmnop" },
  },
  organizerCalendarAddress: "mailto:jonas@weber-haustechnik.test",
  participants: {
    o: {
      name: "Jonas Weber",
      calendarAddress: "mailto:jonas@weber-haustechnik.test",
      roles: { owner: true, attendee: true },
    },
    a: {
      name: "Anna Weber",
      calendarAddress: "mailto:anna@weber-haustechnik.test",
      roles: { attendee: true },
      participationStatus: "accepted",
      expectReply: true,
    },
    k: {
      calendarAddress: "mailto:markus@hoffmann.test",
      roles: { attendee: true },
      participationStatus: "needs-action",
      expectReply: true,
    },
  },
};

/** The lines of one component, unfolded. */
const linesOf = (ics: string, begin = "BEGIN:VEVENT") => {
  const all = ics.replace(/\r\n /g, "").split("\r\n");
  const from = all.indexOf(begin);
  return all.slice(from, all.indexOf(begin.replace("BEGIN", "END"), from) + 1);
};

describe("toICalendar", () => {
  it("writes a REQUEST with organizer, attendees and their answers", () => {
    const ics = toICalendar(meeting, { method: "REQUEST", now: NOW });
    expect(ics).toMatch(
      /^BEGIN:VCALENDAR\r\nPRODID:-\/\/Kontext\/\/Kalender\/\/DE\r\nVERSION:2.0\r\n/,
    );
    expect(ics).toContain("\r\nMETHOD:REQUEST\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(linesOf(ics)).toEqual([
      "BEGIN:VEVENT",
      "UID:4f1c-abnahme",
      "SEQUENCE:2",
      "DTSTAMP:20261027T120000Z",
      "STATUS:CONFIRMED",
      "DTSTART;TZID=Europe/Berlin:20261120T150000",
      "DTEND;TZID=Europe/Berlin:20261120T163000",
      "SUMMARY:Abnahme Bad\\, Hoffmann",
      "DESCRIPTION:Bitte Fliesenmuster mitbringen.\\nZweite Zeile",
      "LOCATION:Hauptstraße 41\\; Ettlingen",
      "CONFERENCE;VALUE=URI;FEATURE=VIDEO;LABEL=Videobesprechung:https://kontext.firma.de/meet/abcdefghijklmnop",
      "TRANSP:OPAQUE",
      "ORGANIZER;CN=Jonas Weber:mailto:jonas@weber-haustechnik.test",
      "ATTENDEE;CN=Jonas Weber;ROLE=CHAIR;PARTSTAT=ACCEPTED:mailto:jonas@weber-haustechnik.test",
      "ATTENDEE;CN=Anna Weber;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=TRUE:mailto:anna@weber-haustechnik.test",
      "ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:markus@hoffmann.test",
      "END:VEVENT",
    ]);
  });

  // RFC 5545 §3.8.1.5: DESCRIPTION is text. Notes in HTML (a Teams invitation from Outlook) go
  // out as their text, with the links' targets (#575).
  it("writes notes in HTML as text", () => {
    const ics = toICalendar(
      {
        ...meeting,
        description:
          '<p>Bitte <b>Muster</b> mitbringen.</p><p><a href="https://bau.test/plan">Plan</a></p>',
        descriptionContentType: "text/html",
      },
      { method: "REQUEST", now: NOW },
    );
    expect(linesOf(ics)).toContain(
      "DESCRIPTION:Bitte Muster mitbringen.\\nPlan <https://bau.test/plan>",
    );
  });

  it("names the zone it uses in a VTIMEZONE", () => {
    const zone = linesOf(toICalendar(meeting, { method: "REQUEST", now: NOW }), "BEGIN:VTIMEZONE");
    expect(zone[1]).toBe("TZID:Europe/Berlin");
    expect(zone).toContain("RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU");
  });

  it("folds long lines at 75 octets without splitting a character", () => {
    const ics = toICalendar({ ...meeting, title: "Ä".repeat(60) }, { method: "REQUEST", now: NOW });
    for (const line of ics.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(linesOf(ics)).toContain(`SUMMARY:${"Ä".repeat(60)}`);
  });

  it("writes times in UTC for UTC and without zone for floating ones", () => {
    const utc = linesOf(
      toICalendar({ ...meeting, timeZone: "Etc/UTC" }, { method: "REQUEST", now: NOW }),
    );
    expect(utc).toContain("DTSTART:20261120T150000Z");
    const floating = toICalendar({ ...meeting, timeZone: null }, { method: "REQUEST", now: NOW });
    expect(linesOf(floating)).toContain("DTSTART:20261120T150000");
    expect(floating).not.toContain("VTIMEZONE");
  });

  it("writes an all-day event as dates, the end the day after", () => {
    const ics = toICalendar(
      { ...meeting, start: "2026-12-24T00:00:00", duration: "P2D", showWithoutTime: true },
      { method: "REQUEST", now: NOW },
    );
    const lines = linesOf(ics);
    expect(lines).toContain("DTSTART;VALUE=DATE:20261224");
    expect(lines).toContain("DTEND;VALUE=DATE:20261226");
    expect(ics).not.toContain("VTIMEZONE");
  });

  it("writes a series with its rule, excluded and changed dates", () => {
    const series: CalendarEvent = {
      ...meeting,
      start: "2026-11-02T09:00:00",
      duration: "PT30M",
      recurrenceRule: {
        frequency: "weekly",
        interval: 2,
        byDay: [{ day: "mo" }],
        until: "2027-03-29T09:00:00",
      },
      recurrenceOverrides: {
        "2026-11-16T09:00:00": { excluded: true },
        "2026-11-30T09:00:00": {
          start: "2026-11-30T11:00:00",
          title: "Teambesprechung (später)",
          "participants/a/participationStatus": "declined",
        },
      },
    };
    const ics = toICalendar(series, { method: "REQUEST", now: NOW });
    const main = linesOf(ics);
    // In winter 09:00 in Berlin is 08:00 UTC.
    expect(main).toContain("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;UNTIL=20270329T070000Z");
    expect(main).toContain("EXDATE;TZID=Europe/Berlin:20261116T090000");
    const changed = linesOf(ics.slice(ics.indexOf("END:VEVENT") + 10));
    expect(changed).toContain("RECURRENCE-ID;TZID=Europe/Berlin:20261130T090000");
    expect(changed).toContain("DTSTART;TZID=Europe/Berlin:20261130T110000");
    expect(changed).toContain("SUMMARY:Teambesprechung (später)");
    expect(changed.some((line) => line.includes("PARTSTAT=DECLINED"))).toBe(true);
    expect(changed.some((line) => line.startsWith("RRULE"))).toBe(false);
  });

  it("writes UNTIL of an all-day series as a date and a count as it is", () => {
    const allDay = { ...meeting, start: "2026-11-02T00:00:00", showWithoutTime: true };
    expect(
      linesOf(
        toICalendar(
          { ...allDay, recurrenceRule: { frequency: "yearly", until: "2030-11-02T00:00:00" } },
          { method: "REQUEST", now: NOW },
        ),
      ),
    ).toContain("RRULE:FREQ=YEARLY;UNTIL=20301102");
    expect(
      linesOf(
        toICalendar(
          {
            ...meeting,
            recurrenceRule: {
              frequency: "monthly",
              byDay: [{ day: "fr", nthOfPeriod: -1 }],
              count: 6,
            },
          },
          { method: "REQUEST", now: NOW },
        ),
      ),
    ).toContain("RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=6");
  });

  it("writes a CANCEL for everyone, and one for those taken off alone", () => {
    const all = toICalendar(meeting, { method: "CANCEL", now: NOW });
    expect(all).toContain("\r\nMETHOD:CANCEL\r\n");
    expect(linesOf(all)).toContain("STATUS:CANCELLED");
    expect(all.match(/^ATTENDEE/gm)).toHaveLength(3);

    const one = linesOf(
      toICalendar(meeting, { method: "CANCEL", now: NOW, only: ["Markus@Hoffmann.test"] }),
    );
    const attendees = one.filter((line) => line.startsWith("ATTENDEE"));
    expect(attendees).toHaveLength(2);
    expect(attendees[1]).toContain("mailto:markus@hoffmann.test");
    expect(attendees.some((line) => line.includes("anna@"))).toBe(false);
  });

  it("leaves the changed dates out of a CANCEL", () => {
    const series: CalendarEvent = {
      ...meeting,
      recurrenceRule: { frequency: "weekly" },
      recurrenceOverrides: { "2026-11-27T15:00:00": { title: "Anders" } },
    };
    const ics = toICalendar(series, { method: "CANCEL", now: NOW });
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it("starts the sequence at 0 and keeps links to documents", () => {
    const ics = linesOf(
      toICalendar(
        {
          ...meeting,
          sequence: undefined,
          links: { d: { href: "https://dokumente.firma.de/f/1", title: "Angebot.pdf" } },
        },
        { method: "REQUEST", now: NOW },
      ),
    );
    expect(ics).toContain("SEQUENCE:0");
    expect(ics).toContain(
      "LINK;LINKREL=related;VALUE=URI;LABEL=Angebot.pdf:https://dokumente.firma.de/f/1",
    );
  });
});

describe("toICalendar: PARTSTAT", () => {
  // RFC 5545 §3.2.12: Ein Wert, den ein Programm nicht kennt, gilt wie NEEDS-ACTION.
  it.each([
    ["accepted", "ACCEPTED"],
    ["delegated", "DELEGATED"],
    ["x-later", "NEEDS-ACTION"],
    ["constructor", "NEEDS-ACTION"],
    ["toString", "NEEDS-ACTION"],
    ["__proto__", "NEEDS-ACTION"],
  ])("schreibt den Status „%s“ als %s", (status, partstat) => {
    const event = {
      ...meeting,
      participants: {
        ...meeting.participants,
        k: { ...meeting.participants!.k!, participationStatus: status as "accepted" },
      },
    };
    const attendees = linesOf(toICalendar(event, { method: "REQUEST", now: NOW })).filter((line) =>
      line.startsWith("ATTENDEE"),
    );
    expect(attendees).toHaveLength(3);
    expect(attendees.find((line) => line.endsWith("mailto:markus@hoffmann.test"))).toContain(
      `;PARTSTAT=${partstat};`,
    );
  });
});

describe("applyPatch", () => {
  it("sets, replaces and removes by path, without touching the base", () => {
    const base = {
      title: "A",
      participants: { a: { name: "Anna", participationStatus: "accepted" } },
      x: 1,
    };
    const patched = applyPatch(base, {
      title: "B",
      "participants/a/participationStatus": "declined",
      x: null,
    });
    expect(patched).toEqual({
      title: "B",
      participants: { a: { name: "Anna", participationStatus: "declined" } },
    });
    expect(base.participants.a.participationStatus).toBe("accepted");
  });

  it("legt jeden Teil eines Pfads als eigenen Schlüssel an, wie er auch heißt", () => {
    const patched = applyPatch({ title: "A" } as Record<string, unknown>, {
      "__proto__/status": "cancelled",
      "constructor/prototype/title": "B",
      toString: "C",
    });
    expect(Object.keys(patched).sort()).toEqual(["__proto__", "constructor", "title", "toString"]);
    expect(Object.getPrototypeOf(patched)).toBe(Object.prototype);
    expect(patched.status).toBeUndefined();
    expect(patched.title).toBe("A");
    expect(JSON.parse(JSON.stringify(patched))).toEqual(
      JSON.parse(
        '{"title":"A","__proto__":{"status":"cancelled"},"constructor":{"prototype":{"title":"B"}},"toString":"C"}',
      ),
    );
    expect(({} as Record<string, unknown>).status).toBeUndefined();
  });

  it("ersetzt mit einem Pfad „__proto__“ einen eigenen Schlüssel dieses Namens", () => {
    // Aus JSON gelesen ist „__proto__“ ein eigener Schlüssel des Patches.
    const patch = JSON.parse('{"__proto__":{"title":"B","status":"cancelled"}}');
    const patched = applyPatch({ title: "A" } as Record<string, unknown>, patch);
    expect(Object.getPrototypeOf(patched)).toBe(Object.prototype);
    expect(patched.title).toBe("A");
    expect(patched.status).toBeUndefined();
    expect(Object.keys(patched)).toEqual(["title", "__proto__"]);
  });
});

describe("toCalendarFile", () => {
  it("writes every event in one file without METHOD, each zone once over all their years", () => {
    // A zone without a yearly rule lists each clock change, so the years show.
    const first: CalendarEvent = { ...meeting, timeZone: "Asia/Jerusalem" };
    const later: CalendarEvent = {
      ...first,
      id: "e2",
      uid: "5a2d-wartung",
      title: "Wartung Heizung",
      start: "2028-03-10T08:00:00",
    };
    const allDay: CalendarEvent = {
      ...meeting,
      id: "e3",
      uid: "6b3e-urlaub",
      title: "Urlaub",
      start: "2026-12-24T00:00:00",
      showWithoutTime: true,
      duration: "P2D",
    };
    const ics = toCalendarFile([first, later, allDay], NOW);
    const lines = ics.replace(/\r\n /g, "").split("\r\n");
    expect(lines).not.toContainEqual(expect.stringMatching(/^METHOD:/));
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(3);
    expect(lines.filter((line) => line === "BEGIN:VTIMEZONE")).toHaveLength(1);
    const zone = linesOf(ics, "BEGIN:VTIMEZONE");
    const years = zone
      .filter((line) => line.startsWith("DTSTART:"))
      .map((line) => line.slice(8, 12));
    expect(years).toContain("2026");
    expect(years).toContain("2028");
    expect(lines).toContain("UID:5a2d-wartung");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261224");
    expect(lines).toContain("DTEND;VALUE=DATE:20261226");
  });

  it("is an empty calendar without events", () => {
    expect(toCalendarFile([], NOW)).toBe(
      "BEGIN:VCALENDAR\r\nPRODID:-//Kontext//Kalender//DE\r\nVERSION:2.0\r\nCALSCALE:GREGORIAN\r\nEND:VCALENDAR\r\n",
    );
  });

  it("keeps each event's status (RFC 8984 §5.1.3), also of one changed date", () => {
    // An invitation called off by its organizer stays in the attendee's calendar as cancelled
    // (Stalwart crates/groupware/src/scheduling/inbound.rs adds STATUS:CANCELLED).
    const cancelled = { ...meeting, status: "cancelled" } as CalendarEvent;
    const tentative = { ...meeting, id: "e2", uid: "t", status: "tentative" } as CalendarEvent;
    const series: CalendarEvent = {
      ...meeting,
      id: "e3",
      uid: "s",
      recurrenceRule: { frequency: "weekly" },
      recurrenceOverrides: { "2026-11-27T15:00:00": { status: "cancelled" } },
    };
    const ics = toCalendarFile([cancelled, tentative, series], NOW);
    const status = (uid: string, nth = 0) =>
      ics
        .split("BEGIN:VEVENT")
        .filter((part) => part.includes(`UID:${uid}\r\n`))
        [nth]?.match(/STATUS:(\w+)/)?.[1];
    expect(status("4f1c-abnahme")).toBe("CANCELLED");
    expect(status("t")).toBe("TENTATIVE");
    expect(status("s")).toBe("CONFIRMED");
    expect(status("s", 1)).toBe("CANCELLED");
  });
});

describe("toICalendar: zones without one yearly rule", () => {
  it("lists the clock changes over the whole series, not only around its start", () => {
    // Israel's summer time starts on the Friday before the last Sunday in March: no BYDAY rule
    // of RFC 5545 fits, so each change is listed.
    const series: CalendarEvent = {
      ...meeting,
      start: "2026-11-05T09:00:00",
      timeZone: "Asia/Jerusalem",
      recurrenceRule: { frequency: "weekly", until: "2031-12-31T09:00:00" },
    };
    const zone = linesOf(toICalendar(series, { method: "REQUEST", now: NOW }), "BEGIN:VTIMEZONE");
    const starts = zone
      .filter((line) => line.startsWith("DTSTART:"))
      .map((line) => line.slice(8, 12));
    expect(starts).toContain("2030");
    expect(starts).toContain("2031");
  });
});
