import { describe, expect, it, vi } from "vitest";
import { changesIn, offsetAt, vtimezone } from "./ical-zone";

describe("offsets", () => {
  it("reads summer and winter time of Berlin", () => {
    expect(offsetAt("Europe/Berlin", new Date("2026-01-15T12:00:00Z"))).toBe(60);
    expect(offsetAt("Europe/Berlin", new Date("2026-07-15T12:00:00Z"))).toBe(120);
    expect(offsetAt("Asia/Kolkata", new Date("2026-07-15T12:00:00Z"))).toBe(330);
    expect(offsetAt("America/New_York", new Date("2026-01-15T12:00:00Z"))).toBe(-300);
  });

  it("finds the changes to the minute", () => {
    expect(changesIn("Europe/Berlin", 2026, 2026)).toEqual([
      { at: Date.parse("2026-03-29T01:00:00Z"), from: 60, to: 120 },
      { at: Date.parse("2026-10-25T01:00:00Z"), from: 120, to: 60 },
    ]);
  });

  // Der Nordosten Brasiliens hatte 2000 nur eine Woche Sommerzeit (tzdata, southamerica).
  it("finds two changes a week apart", () => {
    expect(changesIn("America/Recife", 2000, 2000)).toEqual([
      { at: Date.parse("2000-02-27T02:00:00Z"), from: -120, to: -180 },
      { at: Date.parse("2000-10-08T03:00:00Z"), from: -180, to: -120 },
      { at: Date.parse("2000-10-15T02:00:00Z"), from: -120, to: -180 },
    ]);
  });

  // Mit jedem ersten Jahr liegen die Schritte der Suche anders zu der einen Woche.
  it.each([1993, 1994, 1995, 1996, 1997, 1998, 1999, 2000])(
    "finds the changes a week apart when it starts in %i",
    (year) => {
      expect(changesIn("America/Recife", year, 2000).slice(-2)).toEqual([
        { at: Date.parse("2000-10-08T03:00:00Z"), from: -180, to: -120 },
        { at: Date.parse("2000-10-15T02:00:00Z"), from: -120, to: -180 },
      ]);
    },
  );

  // Tonga stellte zum 1.1.1961 um, São Tomé am 1.1.2018 (tzdata, australasia und africa).
  it("searches the last year to its end and no further", () => {
    expect(changesIn("Pacific/Tongatapu", 1960, 1960)).toEqual([
      { at: Date.parse("1960-12-31T11:40:00Z"), from: 740, to: 780 },
    ]);
    expect(changesIn("Africa/Sao_Tome", 2016, 2017)).toEqual([]);
  });
});

describe("vtimezone", () => {
  it("writes Berlin as two yearly rules", () => {
    expect(vtimezone("Europe/Berlin", 2026)).toEqual([
      "BEGIN:VTIMEZONE",
      "TZID:Europe/Berlin",
      "BEGIN:DAYLIGHT",
      "DTSTART:20240331T020000",
      "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
      "TZOFFSETFROM:+0100",
      "TZOFFSETTO:+0200",
      "END:DAYLIGHT",
      "BEGIN:STANDARD",
      "DTSTART:20241027T030000",
      "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
      "TZOFFSETFROM:+0200",
      "TZOFFSETTO:+0100",
      "END:STANDARD",
      "END:VTIMEZONE",
    ]);
  });

  it("writes the second Sunday in March for New York", () => {
    const lines = vtimezone("America/New_York", 2026);
    expect(lines).toContain("RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU");
    expect(lines).toContain("RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU");
    expect(lines).toContain("TZOFFSETTO:-0400");
  });

  it("writes a zone without summer time as one offset", () => {
    expect(vtimezone("Asia/Kolkata", 2026)).toEqual([
      "BEGIN:VTIMEZONE",
      "TZID:Asia/Kolkata",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0530",
      "TZOFFSETTO:+0530",
      "END:STANDARD",
      "END:VTIMEZONE",
    ]);
  });

  it("writes a fixed offset beyond the IANA names", () => {
    expect(vtimezone("Etc/GMT-15", 2026)).toEqual([
      "BEGIN:VTIMEZONE",
      "TZID:Etc/GMT-15",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+1500",
      "TZOFFSETTO:+1500",
      "END:STANDARD",
      "END:VTIMEZONE",
    ]);
  });

  it("claims no offsets for an unknown zone", () => {
    expect(vtimezone("posixrules", 2026)).toEqual([]);
  });

  it("lists the changes of a zone without a yearly rule until 2100 and the years around", () => {
    const lines = vtimezone("Asia/Jerusalem", 2026, 2500);
    const years = lines.flatMap((line) => line.match(/^DTSTART:(\d+)\d{4}T/)?.[1] ?? []);
    // Israel stellt im Frühjahr am Freitag vor dem letzten Sonntag um, das ist keine Regel nach
    // Woche und Tag: ein Eintrag je Jahr von 2024 bis 2102. Im Herbst gilt der letzte Sonntag.
    expect(years).toHaveLength(79 + 1);
    expect(Math.max(...years.map(Number))).toBe(2102);
    expect(lines).toEqual(vtimezone("Asia/Jerusalem", 2026, 2100));
  });

  it("keeps the yearly rules for a series beyond 2100", () => {
    expect(vtimezone("Europe/Berlin", 2026, 2500)).toEqual(vtimezone("Europe/Berlin", 2026));
  });

  it("lists the changes around an event after 2100", () => {
    const lines = vtimezone("Asia/Jerusalem", 2150);
    const years = lines.flatMap((line) => line.match(/^DTSTART:(\d+)\d{4}T/)?.[1] ?? []);
    expect([...new Set(years)].sort()).toEqual(["2148", "2149", "2150", "2151", "2152"]);
  });

  // Guam übersprang den 31.12.1844, einer der frühesten Wechsel (tzdata, australasia).
  it("lists the changes from the first one on for an event long before", () => {
    expect(vtimezone("Pacific/Guam", 1, 1850)).toContain("DTSTART:18441231T000000");
  });

  it("asks Intl only for the years that can have changes, and not for every day", () => {
    const asked = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts");
    try {
      vtimezone("Asia/Jerusalem", 2026, 2500);
      expect(asked.mock.calls.length).toBeLessThan(10_000);
      asked.mockClear();
      vtimezone("Asia/Jerusalem", 1, 2026);
      expect(asked.mock.calls.length).toBeLessThan(30_000);
    } finally {
      asked.mockRestore();
    }
  });
});
