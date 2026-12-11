import { expect, test } from "@playwright/test";
import { addDays, berlinClock, berlinDate, berlinDay, inBerlin } from "./berlin";

/** Ein Augenblick als Berliner Datum und Uhrzeit ohne Sekunden, „2027-03-28 00:01“. */
const minuteOf = (moment: Date) => berlinClock(moment).slice(0, 16);

test.describe("Berliner Tage und Uhrzeiten", () => {
  // Der Regressionstest nach Mitternacht (contacts.spec.ts) stellt die Uhr auf 0:01 des
  // Folgetags; in den Nächten der Zeitumstellung gilt um 0:01 noch der alte Abstand zu UTC.
  test("trifft 0:01 auch in der Nacht der Umstellung auf Sommerzeit", () => {
    expect(minuteOf(inBerlin(addDays("2027-03-27", 1), "00:01"))).toBe("2027-03-28 00:01");
  });

  test("trifft 0:01 auch in der Nacht der Umstellung auf Winterzeit", () => {
    expect(minuteOf(inBerlin("2027-10-31", "00:01"))).toBe("2027-10-31 00:01");
  });

  // Die Uhr springt um 1:00 UTC (Richtlinie 2000/84/EG). 1:30 Berliner Zeit, als UTC gelesen, liegt
  // schon dahinter, der Augenblick selbst noch davor: Erst der zweite Schritt in inBerlin trifft ihn.
  test("trifft 1:30 in beiden Nächten der Umstellung", () => {
    expect(minuteOf(inBerlin("2027-03-28", "01:30"))).toBe("2027-03-28 01:30");
    expect(minuteOf(inBerlin("2027-10-31", "01:30"))).toBe("2027-10-31 01:30");
  });

  test("trifft 9:00 im Winter und im Sommer", () => {
    expect(minuteOf(inBerlin("2026-12-08", "09:00"))).toBe("2026-12-08 09:00");
    expect(minuteOf(inBerlin("2027-07-01", "09:00"))).toBe("2027-07-01 09:00");
  });

  // Der Runner läuft in UTC: Zwischen Mitternacht und 1:00 (2:00 im Sommer) Berliner Zeit ist
  // sein Tag noch der vorige.
  test("nimmt den Berliner Tag, nicht den in UTC", () => {
    expect(berlinDate(Date.parse("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(berlinDate(Date.parse("2027-07-01T22:30:00Z"))).toBe("2027-07-02");
    expect(berlinDate(Date.parse("2027-07-01T21:30:00Z"))).toBe("2027-07-01");
  });

  test("zählt über den Jahreswechsel", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2026-12-29", 7)).toBe("2027-01-05");
  });

  // Ein Tag der Umstellung hat 23 oder 25 Stunden; 24 Stunden nach 23:30 am Vortag wären im
  // Frühjahr schon der übernächste Tag, 48 Stunden nach 0:30 im Herbst noch der Tag davor.
  test("zählt Kalendertage über beide Zeitumstellungen", () => {
    const beforeSummer = inBerlin("2027-03-27", "23:30");
    expect(berlinDay(1, beforeSummer)).toBe("2027-03-28");
    expect(berlinDay(2, beforeSummer)).toBe("2027-03-29");
    const beforeWinter = inBerlin("2027-10-30", "00:30");
    expect(berlinDay(1, beforeWinter)).toBe("2027-10-31");
    expect(berlinDay(2, beforeWinter)).toBe("2027-11-01");
  });

  test("zählt vom Berliner Tag aus über den Jahreswechsel", () => {
    expect(berlinDay(0, inBerlin("2027-01-01", "00:30"))).toBe("2027-01-01");
    expect(berlinDay(-1, inBerlin("2027-01-01", "00:30"))).toBe("2026-12-31");
  });
});
