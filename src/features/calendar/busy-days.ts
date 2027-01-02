/** An welchen der Tage Termine liegen: für die Punkte im kleinen Monat. */
import { type CalendarEvent, onDay } from "@/lib/jscalendar";

export const busyDays = (days: string[], events: CalendarEvent[]): Set<string> =>
  new Set(days.filter((day) => events.some((event) => onDay(event, day))));
