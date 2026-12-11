import { expect, test } from "@playwright/test";
import { dayAfter, inBerlin } from "./seed-day";

/** Ein Augenblick als Berliner Datum und Uhrzeit, „2027-03-28 00:01“. */
const berlinClock = (moment: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    dateStyle: "short",
    timeStyle: "short",
  }).format(moment);

test.describe("Tag des Seeds", () => {
  // Der Regressionstest nach Mitternacht (contacts.spec.ts) stellt die Uhr auf 0:01 des
  // Folgetags; in den Nächten der Zeitumstellung gilt um 0:01 noch der alte Abstand zu UTC.
  test("trifft 0:01 auch in der Nacht der Umstellung auf Sommerzeit", () => {
    expect(berlinClock(inBerlin(dayAfter("2027-03-27"), "00:01"))).toBe("2027-03-28 00:01");
  });

  test("trifft 0:01 auch in der Nacht der Umstellung auf Winterzeit", () => {
    expect(berlinClock(inBerlin("2027-10-31", "00:01"))).toBe("2027-10-31 00:01");
  });

  // Die Uhr springt um 1:00 UTC (Richtlinie 2000/84/EG). 1:30 Berliner Zeit, als UTC gelesen, liegt
  // schon dahinter, der Augenblick selbst noch davor: Erst der zweite Schritt in inBerlin trifft ihn.
  test("trifft 1:30 in beiden Nächten der Umstellung", () => {
    expect(berlinClock(inBerlin("2027-03-28", "01:30"))).toBe("2027-03-28 01:30");
    expect(berlinClock(inBerlin("2027-10-31", "01:30"))).toBe("2027-10-31 01:30");
  });

  test("trifft 9:00 im Winter und im Sommer", () => {
    expect(berlinClock(inBerlin("2026-12-08", "09:00"))).toBe("2026-12-08 09:00");
    expect(berlinClock(inBerlin("2027-07-01", "09:00"))).toBe("2027-07-01 09:00");
  });
});
