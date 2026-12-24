import { describe, expect, it } from "vitest";
import { eventStartShort, eventWhen } from "./event-when";

describe("eventStartShort", () => {
  it("shows a timed start in the app's zone", () => {
    const utc = eventStartShort({ start: "2026-11-05T08:00:00", timeZone: "Etc/UTC" });
    const berlin = eventStartShort({ start: "2026-11-05T09:00:00", timeZone: "Europe/Berlin" });
    expect(utc).toBe(berlin);
    expect(berlin).toContain("09:00");
    expect(berlin).toContain("2026");
  });

  it("shows an all-day one as its date, without a time", () => {
    const day = eventStartShort({ start: "2026-11-20T00:00:00", showWithoutTime: true });
    expect(day).toContain("20");
    expect(day).not.toContain(":");
  });
});

describe("zones from other programs", () => {
  const event = { start: "2026-12-28T12:00:00", duration: "PT1H" };

  it("shows a fixed offset beyond the IANA names in its own time and in the app's", () => {
    const far = { ...event, timeZone: "Etc/GMT-15" };
    expect(eventWhen(far)).toBe("Montag, 28. Dezember 2026, 12:00–13:00 Uhr (GMT+15:00)");
    // 21:00 UTC am 27., 22:00 in Berlin
    expect(eventStartShort(far)).toBe("So., 27. Dez. 2026, 22:00");
  });

  it("keeps the written time of an unknown zone and names the zone", () => {
    const unknown = { ...event, timeZone: "posixrules" };
    expect(eventWhen(unknown)).toBe("Montag, 28. Dezember 2026, 12:00–13:00 Uhr (posixrules)");
    expect(eventStartShort(unknown)).toBe("Mo., 28. Dez. 2026, 12:00 (posixrules)");
  });

  it("zeigt den Namen einer unbekannten Zone ohne Bidi-Steuerzeichen und höchstens 40 Zeichen", () => {
    for (const [timeZone, name] of [
      ["Büro\u202e/Nord\u2066", "Büro/Nord"],
      ["😀".repeat(40), "😀".repeat(40)],
      ["😀".repeat(41), `${"😀".repeat(39)}…`],
    ] as const) {
      const unknown = { ...event, timeZone };
      expect(eventWhen(unknown)).toBe(`Montag, 28. Dezember 2026, 12:00–13:00 Uhr (${name})`);
      expect(eventStartShort(unknown)).toBe(`Mo., 28. Dez. 2026, 12:00 (${name})`);
    }
  });

  it("keeps the written time also where the app's zone skips an hour", () => {
    const night = { start: "2026-03-29T02:30:00", duration: "PT15M", timeZone: "posixrules" };
    expect(eventWhen(night)).toBe("Sonntag, 29. März 2026, 02:30–02:45 Uhr (posixrules)");
  });
});

describe("very long events", () => {
  it("end at the latest on 31 December 9999", () => {
    const event = { start: "2026-12-28T10:00:00", duration: "P999999999D" };
    expect(eventWhen(event)).toContain("31. Dezember 9999, 23:59");
    expect(eventWhen({ ...event, showWithoutTime: true })).toContain("31. Dezember 9999");
  });
});
