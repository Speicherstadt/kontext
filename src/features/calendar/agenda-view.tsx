/** The coming appointments as a list, grouped by day – handy on a phone. */
import { Repeat } from "lucide-react";
import { COLOR_DOT } from "@/components/ui/color-choice";
import { cn } from "@/lib/cn";
import {
  type CalendarEvent,
  eventKey,
  eventTimes,
  isInstance,
  locationName,
  onDay,
  toLocal,
} from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { type DayTask, tasksOnDay } from "@/lib/task-context";
import { m } from "@/paraglide/messages";
import { EventLink } from "./event-link";
import { calendarColor } from "./event-style";
import { EventTitle } from "./event-title";
import { TaskChip } from "./task-chip";

const dayTitle = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

type Props = {
  /** The days to list; those without anything are left out. */
  days: string[];
  today: string;
  events: CalendarEvent[];
  /** Tasks due, below the day's appointments. */
  tasks?: DayTask[];
  isInvitation: (event: CalendarEvent) => boolean;
};

export const AgendaView = ({ days, today, events, tasks = [], isInvitation }: Props) => {
  const busy = days
    .map((day) => ({
      day,
      list: events
        .filter((event) => onDay(event, day))
        .sort((a, b) => eventTimes(a).start.getTime() - eventTimes(b).start.getTime()),
      due: tasksOnDay(tasks, day),
    }))
    .filter(({ list, due }) => list.length + due.length > 0);

  if (busy.length === 0)
    return <p className="flex-1 px-5 py-6 text-[14px] text-muted">{m.calendar_agenda_empty()}</p>;

  return (
    // Ohne Seitenleiste (unter `lg`) unten Platz für „+“ (calendar-page.tsx), wie in den anderen Ansichten.
    <div className="enter-fade min-h-0 flex-1 overflow-y-auto max-lg:pb-24 max-lg:scroll-pb-24">
      <ol aria-label={m.calendar_agenda()} className="m-0 list-none p-0">
        {busy.map(({ day, list, due }) => (
          <li key={day} className="border-b border-border px-4 py-3 md:px-5">
            <h2
              aria-current={day === today ? "date" : undefined}
              className={cn(
                "m-0 mb-2 text-[13px] font-medium",
                day === today ? "text-accent" : "text-muted",
              )}
            >
              {dayTitle.format(new Date(`${day}T12:00:00Z`))}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {list.map((event) => (
                <li key={eventKey(event)}>
                  <AgendaItem event={event} invitation={isInvitation(event)} />
                </li>
              ))}
              {due.map((entry) => (
                <li
                  key={entry.task.id}
                  className="relative flex items-center gap-3 rounded-lg px-2 py-1 hover:bg-hover has-[a:focus-visible]:[outline:var(--focus-ring)] has-[a:focus-visible]:outline-offset-(--focus-offset) pointer-coarse:py-0"
                >
                  <span className="w-[92px] shrink-0 font-mono text-[12px] text-muted">
                    {(!entry.overdue && entry.task.dueTime) || m.calendar_task()}
                  </span>
                  <TaskChip entry={entry} size="md" />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
};

const AgendaItem = ({ event, invitation }: { event: CalendarEvent; invitation: boolean }) => {
  const { start, end, allDay } = eventTimes(event);
  const where = locationName(event);
  return (
    <EventLink
      event={event}
      className="flex items-start gap-3 rounded-lg px-2 py-1.5 pointer-coarse:min-h-11 pointer-coarse:py-2.5 text-fg no-underline hover:bg-hover"
    >
      <span className="w-[92px] shrink-0 font-mono text-[12px] text-muted">
        {allDay
          ? m.calendar_all_day()
          : `${toLocal(start).slice(11, 16)}–${toLocal(end).slice(11, 16)}`}
      </span>
      <span
        aria-hidden="true"
        style={calendarColor(event)}
        className={cn(
          "mt-1 size-2 shrink-0",
          invitation
            ? "rounded-full border border-dashed border-muted"
            : ["bg-[var(--cal)]", COLOR_DOT],
        )}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.5 text-[14px] font-medium">
          <EventTitle event={event} />
          {isInstance(event) ? (
            <Repeat size={12} className="shrink-0 text-muted" aria-label={m.calendar_repeat()} />
          ) : null}
        </span>
        {where ? <span className="truncate text-[12px] text-muted">{where}</span> : null}
      </span>
    </EventLink>
  );
};
