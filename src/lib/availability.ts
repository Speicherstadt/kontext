/**
 * Colleagues' free and busy times for planning an appointment: what each attendee is doing at the
 * chosen time, and the next times in which everyone is free. Pure functions over the busy periods
 * that `Principal/getAvailability` returns (draft-ietf-jmap-calendars, Stalwart
 * crates/jmap/src/principal/availability/mod.rs). Times are epoch milliseconds.
 */
import { addDays, dateKey, fromLocal, minutesInDay } from "./jscalendar";

export type BusyStatus = "confirmed" | "tentative" | "unavailable";

export type Busy = { start: number; end: number; status: BusyStatus };

/** One attendee: their busy periods, or null when Kontext cannot know (someone outside the company, or who does not show them). */
export type Schedule = { email: string; busy: Busy[] | null };

export type PersonStatus =
  | { kind: "free" }
  | { kind: "busy"; until: number; tentative: boolean }
  | { kind: "unavailable"; until: number }
  | { kind: "unknown" };

export type Slot = { start: number; end: number };

/** The working day the suggestions stay in, in local hours, and which weekdays (0 = Sunday). */
export type Workday = { startHour: number; endHour: number; weekdays: number[] };

export const WORKDAY: Workday = { startHour: 7, endHour: 18, weekdays: [1, 2, 3, 4, 5] };

const overlaps = (busy: Busy, start: number, end: number): boolean =>
  busy.start < end && busy.end > start;

/** Whether the attendee is free between `start` and `end`; when not, until when they are busy or unavailable. */
export const statusDuring = (busy: Busy[] | null, start: number, end: number): PersonStatus => {
  if (!busy) return { kind: "unknown" };
  const hits = busy.filter((b) => overlaps(b, start, end));
  if (!hits.length) return { kind: "free" };
  const until = Math.max(...hits.map((b) => b.end));
  if (hits.every((b) => b.status === "unavailable")) return { kind: "unavailable", until };
  return {
    kind: "busy",
    until,
    tentative: hits.every((b) => b.status === "tentative" || b.status === "unavailable"),
  };
};

/** All busy periods of everyone, sorted and joined where they touch or overlap. */
export const mergeBusy = (schedules: Schedule[]): Slot[] =>
  schedules
    .flatMap((s) => s.busy ?? [])
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start)
    .reduce<Slot[]>((merged, period) => {
      const last = merged.at(-1);
      if (last && period.start <= last.end) last.end = Math.max(last.end, period.end);
      else merged.push({ ...period });
      return merged;
    }, []);

const STEP = 30 * 60_000;

/** The first instant at or after `time` on the half hour. */
const ceilToStep = (time: number): number => Math.ceil(time / STEP) * STEP;

/** The working hours of one local day, or null on a day off. */
const workingHours = (day: string, workday: Workday): Slot | null => {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (!workday.weekdays.includes(weekday)) return null;
  const hour = (h: number) => `${day}T${String(h).padStart(2, "0")}:00:00`;
  return {
    start: fromLocal(hour(workday.startHour)).getTime(),
    end: fromLocal(hour(workday.endHour)).getTime(),
  };
};

/**
 * The next times of `minutes` length, from `from` on, in which every attendee whose times are
 * known is free: on the half hour, inside the working day, at most `limit`, looking `days` ahead.
 */
export const freeSlots = (
  schedules: Schedule[],
  from: number,
  minutes: number,
  {
    workday = WORKDAY,
    limit = 3,
    days = 14,
  }: { workday?: Workday; limit?: number; days?: number } = {},
): Slot[] => {
  const busy = mergeBusy(schedules);
  const length = minutes * 60_000;
  const slots: Slot[] = [];
  const firstDay = dateKey(new Date(from));
  // let: Cursor über die Tage, bis `limit` Vorschläge da sind
  for (let offset = 0; offset < days && slots.length < limit; offset++) {
    const hours = workingHours(addDays(firstDay, offset), workday);
    if (!hours) continue;
    // let: Cursor im Tag, springt hinter einen belegten Block oder einen Vorschlag
    let start = ceilToStep(Math.max(hours.start, from));
    while (start + length <= hours.end && slots.length < limit) {
      const end = start + length;
      const blocking = busy.find((b) => b.start < end && b.end > start);
      if (blocking) {
        start = ceilToStep(blocking.end);
        continue;
      }
      slots.push({ start, end });
      // Der nächste Vorschlag direkt danach, nicht eine halbe Stunde später.
      start = end;
    }
  }
  return slots;
};

/**
 * Where a time lies in the hours shown of one local day, as fractions of that span; null when
 * it is outside. By the clock, like the hour marks, so the day the clocks change lines up too.
 */
export const dayPart = (
  start: number,
  end: number,
  day: string,
  { startHour, endHour }: Pick<Workday, "startHour" | "endHour">,
): { left: number; width: number } | null => {
  const first = startHour * 60;
  const span = (endHour - startHour) * 60;
  const from = Math.max(minutesInDay(new Date(start), day), first);
  const to = Math.min(minutesInDay(new Date(end), day), first + span);
  return to > from ? { left: (from - first) / span, width: (to - from) / span } : null;
};

/** The busy periods of one local day, cut to the hours shown, as fractions of that span. */
export const dayBars = (
  busy: Busy[],
  day: string,
  hours: Pick<Workday, "startHour" | "endHour">,
): { left: number; width: number; status: BusyStatus }[] =>
  busy.flatMap((b) => {
    const part = dayPart(b.start, b.end, day, hours);
    return part ? [{ ...part, status: b.status }] : [];
  });

/**
 * A period with the slot cut out of it: the parts before and after, none when it is inside.
 * "unavailable" is both the time outside working hours and an invitation not answered yet
 * (`ComponentBusy::busy_level`, crates/groupware/src/calendar/availability.rs). Only a period of
 * exactly the slot's times is taken for the invitation, a longer one for the working hours.
 */
const cutOut = (busy: Busy, slot: Slot): Busy[] =>
  (
    busy.status === "unavailable"
      ? busy.start === slot.start && busy.end === slot.end
      : busy.start <= slot.start && busy.end >= slot.end
  )
    ? [
        { ...busy, end: slot.start },
        { ...busy, start: slot.end },
      ].filter((part) => part.end > part.start)
    : [busy];

/**
 * Leaves out the appointment being edited: it sits with its old times in the calendar of
 * everyone it was sent to, and would otherwise clash with itself. Someone added just now has no
 * copy of it, so a period at that time there is a real appointment.
 * Stalwart joins touching and overlapping periods into one (BusyTimeline::merge_into,
 * crates/jmap/src/principal/availability/timeline.rs), so the old times are cut out of the period that
 * covers them, keeping an appointment right before or after.
 */
export const withoutEvent = (
  schedules: Schedule[],
  event: (Slot & { invited: Set<string> }) | null,
): Schedule[] =>
  event
    ? schedules.map((s) =>
        event.invited.has(s.email)
          ? { ...s, busy: s.busy?.flatMap((b) => cutOut(b, event)) ?? null }
          : s,
      )
    : schedules;
