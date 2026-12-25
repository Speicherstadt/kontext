import { describe, expect, it } from "vitest";
import { deadlineOf, type OpenDeadline, overdueBefore, withDeadline } from "./open-deadline";

/** Ortszeit in Berlin als Zeitpunkt; im Winter UTC+1. */
const winter = (local: string) => new Date(`${local}:00+01:00`);

describe("die Frist je Postfach", () => {
  it("ist zuerst aus, und aus wird nicht gespeichert", () => {
    expect(deadlineOf({}, "info")).toBe(0);
    expect(withDeadline({}, "info", 2)).toEqual({ info: 2 });
    expect(withDeadline({ info: 2, post: 1 }, "info", 0)).toEqual({ post: 1 });
  });

  it("nimmt, was gespeichert ist und keine Frist sein kann, als aus", () => {
    expect(deadlineOf({ info: 4 as OpenDeadline }, "info")).toBe(0);
  });
});

// 2026-12-07 ist ein Montag.
describe("welche Mails länger als N Arbeitstage da sind", () => {
  it.each<[string, string, OpenDeadline, string]>([
    ["Dienstag, ein Tag: gestern um dieselbe Zeit", "2026-12-08T15:00", 1, "2026-12-07T15:00"],
    ["Montag, ein Tag: Freitag um dieselbe Zeit", "2026-12-07T15:00", 1, "2026-12-04T15:00"],
    ["Montag, fünf Tage: Montag davor", "2026-12-07T15:00", 5, "2026-11-30T15:00"],
    ["Mittwoch, drei Tage: über das Wochenende", "2026-12-09T09:30", 3, "2026-12-04T09:30"],
    ["Samstag: der Freitag ist ganz um", "2026-12-05T11:00", 1, "2026-12-04T00:00"],
    ["Sonntag wie Samstag", "2026-12-06T23:59", 1, "2026-12-04T00:00"],
    ["Montag vor acht: noch wie am Wochenende", "2026-12-07T07:59", 1, "2026-12-04T00:00"],
    ["Dienstag vor acht: das Wochenende noch nicht", "2026-12-08T03:00", 1, "2026-12-05T00:00"],
  ])("%s", (_, now, days, before) => {
    expect(overdueBefore(winter(now), days)).toEqual(winter(before));
  });

  it("zählt eine Mail vom Wochenende ab Montag um acht", () => {
    const sunday = winter("2026-12-06T12:00");
    expect(sunday < overdueBefore(winter("2026-12-08T07:59"), 1)).toBe(false);
    expect(sunday < overdueBefore(winter("2026-12-08T08:00"), 1)).toBe(true);
  });

  it("rechnet in der Zeit der Firma, auch über die Zeitumstellung", () => {
    // Umstellung am Sonntag, 25.10.2026: Montag UTC+1, Freitag davor UTC+2.
    expect(overdueBefore(winter("2026-10-26T15:00"), 1)).toEqual(
      new Date("2026-10-23T15:00:00+02:00"),
    );
  });

  it("geht nie zurück: Was überfällig ist, bleibt es", () => {
    const hours = Array.from({ length: 24 * 21 }, (_, hour) =>
      overdueBefore(new Date(Date.UTC(2026, 9, 12, hour, 30)), 2).getTime(),
    );
    expect(hours).toEqual([...hours].sort((a, b) => a - b));
  });
});
