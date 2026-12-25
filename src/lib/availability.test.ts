import { describe, expect, it } from "vitest";
import {
  type Busy,
  dayBars,
  dayPart,
  freeSlots,
  mergeBusy,
  type Schedule,
  statusDuring,
  withoutEvent,
} from "./availability";
import { fromLocal } from "./jscalendar";

/** Local time on Tuesday 27 October 2026 (Europe/Berlin), or another day. */
const at = (time: string, day = "2026-10-27") => fromLocal(`${day}T${time}:00`).getTime();
const busy = (from: string, to: string, status: Busy["status"] = "confirmed", day?: string) => ({
  start: at(from, day),
  end: at(to, day),
  status,
});

const anna: Schedule = {
  email: "anna@weber.test",
  busy: [busy("09:00", "11:30"), busy("15:00", "16:00", "tentative")],
};
const max: Schedule = { email: "max@weber.test", busy: [busy("14:00", "17:00")] };
const guest: Schedule = { email: "kunde@example.test", busy: null };

describe("availability", () => {
  it("tells free, busy until when, tentative and unknown apart", () => {
    expect(statusDuring(anna.busy, at("10:00"), at("11:00"))).toEqual({
      kind: "busy",
      until: at("11:30"),
      tentative: false,
    });
    expect(statusDuring(anna.busy, at("15:30"), at("16:30"))).toMatchObject({ tentative: true });
    expect(statusDuring(anna.busy, at("11:30"), at("12:00"))).toEqual({ kind: "free" });
    expect(statusDuring(guest.busy, at("10:00"), at("11:00"))).toEqual({ kind: "unknown" });
  });

  it("joins overlapping and touching periods", () => {
    const merged = mergeBusy([
      { email: "a", busy: [busy("09:00", "10:00"), busy("13:00", "14:00")] },
      { email: "b", busy: [busy("09:30", "11:00"), busy("11:00", "11:30")] },
    ]);
    expect(merged).toEqual([
      { start: at("09:00"), end: at("11:30") },
      { start: at("13:00"), end: at("14:00") },
    ]);
  });

  it("suggests the next hours in which everyone is free, inside the working day", () => {
    const slots = freeSlots([anna, max, guest], at("10:00"), 60);
    expect(slots).toEqual([
      { start: at("11:30"), end: at("12:30") },
      { start: at("12:30"), end: at("13:30") },
      { start: at("17:00"), end: at("18:00") },
    ]);
  });

  it("skips the weekend and starts on the half hour", () => {
    // Friday 30 October, 17:10: nothing fits that day, Saturday and Sunday are off.
    const slots = freeSlots([], at("17:10", "2026-10-30"), 60, { limit: 1 });
    expect(slots).toEqual([{ start: at("07:00", "2026-11-02"), end: at("08:00", "2026-11-02") }]);
  });

  it("rounds the start and the end of a busy period up to the half hour", () => {
    expect(freeSlots([], at("09:10"), 30, { limit: 1 })).toEqual([
      { start: at("09:30"), end: at("10:00") },
    ]);
    const short: Schedule = { email: "s", busy: [busy("09:30", "10:10")] };
    expect(freeSlots([short], at("09:30"), 30, { limit: 1 })).toEqual([
      { start: at("10:30"), end: at("11:00") },
    ]);
  });

  it("looks only as many days ahead as asked", () => {
    // Freitag 17:10: Der Rest des Freitags, Samstag und Sonntag haben keine Arbeitszeit.
    expect(freeSlots([], at("17:10", "2026-10-30"), 60, { days: 3 })).toEqual([]);
    expect(freeSlots([], at("17:10", "2026-10-30"), 60, { days: 4, limit: 1 })).toEqual([
      { start: at("07:00", "2026-11-02"), end: at("08:00", "2026-11-02") },
    ]);
  });

  // Abweichung des Umbaus von main bei ungültiger Eingabe: Eine Dauer oder eine Zahl, die keine
  // Zahl ist, ergab Vorschläge mit NaN statt keiner.
  it("suggests nothing for a length or a limit that is not a number", () => {
    expect(freeSlots([], at("10:00"), Number.NaN)).toEqual([]);
    expect(freeSlots([], at("10:00"), 60, { limit: Number.NaN })).toEqual([]);
    expect(freeSlots([], at("10:00"), 0, { limit: Number.NaN })).toEqual([]);
  });

  it("places the busy periods of a day as parts of the hours shown", () => {
    const bars = dayBars(anna.busy!, "2026-10-27", { startHour: 7, endHour: 18 });
    expect(bars).toHaveLength(2);
    expect(bars[0]!.left).toBeCloseTo(2 / 11);
    expect(bars[0]!.width).toBeCloseTo(2.5 / 11);
    expect(bars[1]!.status).toBe("tentative");
    expect(dayBars(anna.busy!, "2026-10-28", { startHour: 7, endHour: 18 })).toEqual([]);
  });

  it("leaves out the appointment being edited, only for whom it was in", () => {
    const editing = { start: at("10:00"), end: at("11:00") };
    const invited = new Set(["anna@weber.test"]);
    const annaThere: Schedule = {
      email: "anna@weber.test",
      // Her copy of the meeting and another appointment right after it, as separate periods.
      busy: [busy("10:00", "11:00"), busy("11:00", "12:00")],
    };
    // Max is newly invited and has something else at exactly that time.
    const maxNew: Schedule = { email: "max@weber.test", busy: [busy("10:00", "11:00")] };
    const [a, mx, g] = withoutEvent([annaThere, maxNew, guest], { ...editing, invited });
    expect(statusDuring(a!.busy, editing.start, editing.end)).toEqual({ kind: "free" });
    expect(statusDuring(mx!.busy, editing.start, editing.end).kind).toBe("busy");
    expect(g!.busy).toBeNull();
    expect(withoutEvent([anna], null)[0]).toBe(anna);
  });

  it("cuts the appointment being edited out of a period Stalwart joined with its neighbours", () => {
    // The weekly meeting 07:30–08:00, her copy 08:00–09:00 and her own 09:00–10:00, as one period.
    const editing = { start: at("08:00"), end: at("09:00"), invited: new Set([anna.email]) };
    const [a] = withoutEvent([{ email: anna.email, busy: [busy("07:30", "10:00")] }], editing);
    expect(a!.busy).toEqual([busy("07:30", "08:00"), busy("09:00", "10:00")]);
    expect(statusDuring(a!.busy, editing.start, editing.end)).toEqual({ kind: "free" });
    expect(statusDuring(a!.busy, at("09:00"), at("10:00")).kind).toBe("busy");
  });

  it("leaves out the appointment being edited while its invitation is unanswered", () => {
    // Stalwart nennt eine unbeantwortete Einladung „unavailable“ und verbindet sie nicht mit Annas
    // eigenem Termin gleich danach.
    const editing = { start: at("08:00"), end: at("09:00"), invited: new Set([anna.email]) };
    const own = busy("09:00", "10:00");
    const [a] = withoutEvent(
      [{ email: anna.email, busy: [busy("08:00", "09:00", "unavailable"), own] }],
      editing,
    );
    expect(a!.busy).toEqual([own]);
  });

  it.each([
    ["am Anfang", "12:00", "13:00"],
    ["am Ende", "17:00", "18:00"],
  ])(
    "behält die Zeit außerhalb der Arbeitszeit, wenn der Termin %s darin liegt",
    (_, start, end) => {
      const off = busy("12:00", "18:00", "unavailable");
      const editing = { start: at(start), end: at(end), invited: new Set([anna.email]) };
      const [a] = withoutEvent([{ email: anna.email, busy: [off] }], editing);
      expect(a!.busy).toEqual([off]);
    },
  );

  it("places times by the clock, also on the day the clocks go back", () => {
    // 25 October 2026 has 25 hours; 10:00 is still 9/17 of the way from 01:00 to 18:00.
    const hours = { startHour: 1, endHour: 18 };
    const day = "2026-10-25";
    const ten = dayPart(at("10:00", day), at("11:00", day), day, hours)!;
    expect(ten.left).toBeCloseTo(9 / 17);
    expect(ten.width).toBeCloseTo(1 / 17);
    const [bar] = dayBars([busy("10:00", "11:00", "confirmed", day)], day, hours);
    expect(bar!.left).toBeCloseTo(9 / 17);
    expect(dayPart(at("19:00", day), at("20:00", day), day, hours)).toBeNull();
    expect(dayPart(at("17:00", day), at("09:00", "2026-10-26"), day, hours)).toMatchObject({
      width: 1 / 17,
    });
  });

  it("unterscheidet unavailable (außerhalb der Arbeitszeit) von belegt und schlägt dort nichts vor", () => {
    const partTime: Schedule = {
      email: "anna@weber.test",
      busy: [busy("12:00", "18:00", "unavailable")],
    };
    expect(statusDuring(partTime.busy, at("15:00"), at("16:00"))).toEqual({
      kind: "unavailable",
      until: at("18:00"),
    });
    const slots = freeSlots([partTime], at("13:00"), 60, { limit: 1 });
    expect(slots).toEqual([{ start: at("07:00", "2026-10-28"), end: at("08:00", "2026-10-28") }]);

    const editing = { start: at("15:00"), end: at("16:00"), invited: new Set([partTime.email]) };
    const [kept] = withoutEvent([partTime], editing);
    expect(kept!.busy).toEqual(partTime.busy);
  });
});
