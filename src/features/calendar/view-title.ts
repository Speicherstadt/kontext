/** Die Überschrift über einer Ansicht des Kalenders. */
import { LOCALE } from "@/lib/locale";

const dayMonth = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const longDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const monthTitle = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const longDayWithYear = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** „Montag, 21. Dezember 2026“, der Name eines Tages, von dem nur die Zahl zu sehen ist. */
export const fullDay = (day: string): string =>
  longDayWithYear.format(new Date(`${day}T12:00:00Z`));

/** „Montag, 21. Dezember“ */
export const dayTitle = (day: string): string => longDay.format(new Date(`${day}T12:00:00Z`));

const rangeTitle = (days: string[]): string => {
  const first = new Date(`${days[0]}T12:00:00Z`);
  const last = new Date(`${days.at(-1)}T12:00:00Z`);
  if (days.length === 1) return dayTitle(days[0]!);
  return first.getUTCMonth() === last.getUTCMonth()
    ? `${first.getUTCDate()}.–${dayMonth.format(last)}`
    : `${dayMonth.format(first)} – ${dayMonth.format(last)}`;
};

/** Der Monat in der Monatsansicht, sonst ihre Tage (die Liste: erster und letzter). */
export const viewTitle = (month: boolean, selected: string, days: string[]): string =>
  month ? monthTitle.format(new Date(`${selected.slice(0, 7)}-15T12:00:00Z`)) : rangeTitle(days);
