import { describe, expect, it } from "vitest";
import { hasStart, intlZone, isAppointment } from "./local-time";

describe("hasStart", () => {
  // RFC 8984 §1.4.5: YYYY-MM-DDTHH:MM:SS, Bruchteile erlaubt, ohne Versatz.
  it("takes a LocalDateTime", () => {
    for (const start of ["2026-12-28T12:00:00", "2026-12-28T12:00:00.5", "0001-01-01T00:00:00"]) {
      expect(hasStart({ start })).toBe(true);
    }
  });

  it("takes nothing else, also not what Date.parse reads as a date", () => {
    const others = [
      "",
      "2026",
      "2026-12",
      "2026-12-28 12:00:00",
      "Dec 28 2026 ",
      "2026-13-01T12:00:00",
    ];
    for (const start of [...others, "+012026-12-28T12:00:00", undefined, null, 5]) {
      expect(hasStart({ start })).toBe(false);
    }
  });
});

describe("isAppointment", () => {
  it("is an event with a start, also without a type, but no task", () => {
    const start = "2026-12-28T12:00:00";
    const [event, untyped, task, undated] = [
      { "@type": "Event", start },
      { start },
      { "@type": "Task", start },
      { "@type": "Event", start: undefined },
    ];
    expect(isAppointment(event)).toBe(true);
    expect(isAppointment(untyped)).toBe(true);
    expect(isAppointment(task)).toBe(false);
    expect(isAppointment(undated)).toBe(false);
  });
});

describe("intlZone", () => {
  it("leaves a zone Intl knows as it is", () => {
    for (const zone of ["Europe/Berlin", "Etc/UTC", "Etc/GMT-14", "Etc/GMT+12", "Asia/Kolkata"]) {
      expect(intlZone(zone)).toBe(zone);
    }
  });

  // Etc/GMT-15 liegt östlich (tzdata, Datei etcetera: „POSIX-style signs“): UTC+15.
  it("reads a fixed offset beyond the IANA names by its hours, with the sign turned", () => {
    expect(intlZone("Etc/GMT-15")).toBe("+15:00");
    expect(intlZone("Etc/GMT+13")).toBe("-13:00");
  });

  it("is null for a name that says no zone", () => {
    for (const zone of ["", "Factory", "posixrules", "Etc/GMT-24", "W. Europe Standard Time"]) {
      expect(intlZone(zone)).toBeNull();
    }
  });
});
