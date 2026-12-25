/**
 * „An offene Mails erinnern“, je gemeinsamem Postfach in der Firmenverwaltung: ab wie vielen
 * Arbeitstagen eine offene Mail überfällig ist. Server (server/overdue) und App rechnen damit. Rein.
 *
 * Ein Arbeitstag ist Montag bis Freitag in der Zeit der Firma und beginnt um acht: Was nachts oder
 * am Wochenende kommt, zählt ab dem nächsten Morgen, und niemand wird um Mitternacht erinnert.
 * Feiertage kennt Kontext nicht.
 */
import { dateKey, fromLocal, toLocal } from "./jscalendar";
import { ZONE, zonedParts } from "./local-time";

/** In Arbeitstagen; 0 ist aus. */
export const OPEN_DEADLINES = [0, 1, 2, 3, 5] as const;

export type OpenDeadline = (typeof OPEN_DEADLINES)[number];

export type OpenDeadlines = Record<string, OpenDeadline>;

/** Die Frist des Postfachs `accountId`; aus, wo keine gespeichert ist. */
export const deadlineOf = (deadlines: OpenDeadlines, accountId: string): OpenDeadline =>
  OPEN_DEADLINES.find((days) => days === deadlines[accountId]) ?? 0;

/** Die gespeicherten Fristen mit einer geänderten; „aus“ wird nicht gespeichert. */
export const withDeadline = (
  deadlines: OpenDeadlines,
  accountId: string,
  days: OpenDeadline,
): OpenDeadlines => {
  const { [accountId]: _, ...others } = deadlines;
  return days ? { ...others, [accountId]: days } : others;
};

const MORNING = 8;
const DAY_MS = 86_400_000;

/** Tage als Zahl seit 1970, ohne Zone: So zählt eine Zeitumstellung nicht mit. */
const dayOf = (key: string) => Date.parse(`${key}T00:00:00Z`) / DAY_MS;
const keyOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** Tag 0 war ein Donnerstag; 0 ist Montag. */
const isWorkday = (day: number) => (day + 3) % 7 < 5;

/** Der `count`-te Arbeitstag vor `day`. */
const workdaysBefore = (day: number, count: number): number => {
  if (count === 0) return day;
  return workdaysBefore(day - 1, isWorkday(day - 1) ? count - 1 : count);
};

/** Mails, die vor diesem Zeitpunkt kamen, sind um `now` länger als `days` Arbeitstage da. */
export const overdueBefore = (now: Date, days: number): Date => {
  const today = dayOf(dateKey(now));
  const { h } = zonedParts(now, ZONE);
  if (isWorkday(today) && h >= MORNING) {
    return fromLocal(`${keyOf(workdaysBefore(today, days))}T${toLocal(now).slice(11)}`);
  }
  // Außerhalb der Arbeitszeit gilt der Stand vom Ende des letzten Arbeitstags.
  return fromLocal(`${keyOf(workdaysBefore(today, days + 1) + 1)}T00:00:00`);
};
