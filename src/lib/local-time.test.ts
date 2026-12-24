import { describe, expect, it } from "vitest";
import { intlZone } from "./local-time";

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
