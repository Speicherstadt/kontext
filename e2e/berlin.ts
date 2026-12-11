/**
 * Tage und Uhrzeiten in Berlin, der Zeitzone der Testdaten und des Browsers (playwright.config.ts);
 * der Runner läuft in UTC. Jede Spec rechnet ihre Berliner Tage hier, damit Mitternacht,
 * Jahreswechsel und Zeitumstellung an einer Stelle richtig sind (#452, #503). Ohne Imports, damit
 * jede Datei in e2e/ sie nutzen kann, auch helpers.ts, ohne Importzyklus.
 */

const DAY = 86_400_000;

/** „sv-SE“ schreibt ISO-nah: „2026-12-11 09:30:00“. */
const BERLIN = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
  dateStyle: "short",
  timeStyle: "medium",
});

/** Ein Augenblick als Berliner Datum und Uhrzeit, „YYYY-MM-DD HH:MM:SS“. */
export const berlinClock = (at: Date | number) => BERLIN.format(at);

/** Der Berliner Tag eines Augenblicks als „YYYY-MM-DD“. */
export const berlinDate = (at: Date | number) => berlinClock(at).slice(0, 10);

/**
 * Ein Tag `days` Kalendertage nach einem anderen, beide als „YYYY-MM-DD“. Kalendertage, nicht je
 * 24 Stunden: Um eine Zeitumstellung hat ein Berliner Tag 23 oder 25 Stunden. So rechnet auch der
 * Seed (dev/seed-objects.ts `localStart`).
 */
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Der Berliner Tag `days` Kalendertage nach heute als „YYYY-MM-DD“ (negativ: vor heute). */
export const berlinDay = (days = 0, now: Date | number = Date.now()) =>
  addDays(berlinDate(now), days);

/** Berlins Abstand zu UTC in Minuten in einem Augenblick (60 oder 120). */
const berlinOffsetAt = (instant: number) => {
  const name = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Berlin",
    timeZoneName: "longOffset",
  })
    .formatToParts(instant)
    .find((part) => part.type === "timeZoneName")!.value; // "GMT+01:00"
  const [hours, minutes] = name.slice(4).split(":").map(Number);
  return (name[3] === "-" ? -1 : 1) * (hours! * 60 + minutes!);
};

/**
 * Ein Augenblick an einem Tag um `time` („HH:MM“) Berliner Zeit. Der Abstand zu UTC gilt für den
 * Augenblick selbst, nicht für den Tag: In der Nacht der Zeitumstellung ist er um 0:01 ein
 * anderer als mittags. Der zweite Schritt korrigiert die erste Schätzung.
 */
export const inBerlin = (day: string, time: string) => {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const guess = asUtc - berlinOffsetAt(asUtc) * 60_000;
  return new Date(asUtc - berlinOffsetAt(guess) * 60_000);
};
