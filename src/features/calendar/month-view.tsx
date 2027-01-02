/**
 * The month as six weeks: each day with its first appointments, "+2 weitere" for the rest. On a
 * phone the days show dots; tapping a day opens it.
 */
import { Link } from "@tanstack/react-router";
import { COLOR_DOT } from "@/components/ui/color-choice";
import { cn } from "@/lib/cn";
import { monthDays } from "@/lib/date-field";
import { weekdayHeads } from "@/lib/format";
import { type CalendarEvent, eventKey, eventTimes, onDay, toLocal } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { type DayTask, tasksOnDay } from "@/lib/task-context";
import { m } from "@/paraglide/messages";
import { markColor, useDayMarks } from "./day-marks";
import { EventLink } from "./event-link";
import { calendarColor } from "./event-style";
import { EventTitle } from "./event-title";
import { TaskChip } from "./task-chip";
import { fullDay } from "./view-title";

const WEEKDAYS = weekdayHeads(LOCALE);
const SHOWN = 3;

/** All-day events first, then by start. */
const byStart = (a: CalendarEvent, b: CalendarEvent) => {
  const x = eventTimes(a);
  const y = eventTimes(b);
  return Number(y.allDay) - Number(x.allDay) || x.start.getTime() - y.start.getTime();
};

type Props = {
  selected: string;
  today: string;
  events: CalendarEvent[];
  /** Tasks due; on a day after its appointments, within the same few lines. */
  tasks?: DayTask[];
  isInvitation: (event: CalendarEvent) => boolean;
  compact: boolean;
};

export const MonthView = ({
  selected,
  today,
  events,
  tasks = [],
  isInvitation,
  compact,
}: Props) => {
  const days = monthDays(selected);
  const month = selected.slice(0, 7);
  const { hints, describedBy } = useDayMarks({ selected, today });
  return (
    <div className="enter-fade flex min-h-0 flex-1 flex-col">
      {hints}
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((day) => (
          <span key={day} className="px-2 py-2 text-[12px] text-muted">
            {day}
          </span>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-[repeat(6,minmax(min-content,1fr))] overflow-y-auto max-lg:pb-24 max-lg:scroll-pb-24">
        {days.map((day) => {
          const list = events.filter((event) => onDay(event, day)).sort(byStart);
          const due = tasksOnDay(tasks, day);
          // At least one line for tasks when there are any.
          const eventLines = Math.min(list.length, due.length ? SHOWN - 1 : SHOWN);
          const taskLines = Math.min(due.length, SHOWN - eventLines);
          const hidden = list.length - eventLines + due.length - taskLines;
          return (
            <div
              key={day}
              data-month-day={day}
              className={cn(
                "relative flex min-h-[72px] min-w-0 flex-col gap-0.5 border-r border-b border-border p-1 md:min-h-[96px]",
                day.slice(0, 7) !== month && "bg-side",
              )}
            >
              <MonthDay
                day={day}
                selected={day === selected}
                today={day === today}
                inMonth={day.slice(0, 7) === month}
                describedBy={describedBy(day)}
                compact={compact}
              />
              {compact ? (
                <span className="flex flex-wrap gap-0.5 px-1">
                  {list.slice(0, 4).map((event) => (
                    <span
                      key={eventKey(event)}
                      className={cn("size-1.5 bg-[var(--cal)]", COLOR_DOT)}
                      style={calendarColor(event)}
                    />
                  ))}
                  {due.length ? (
                    <span
                      role="img"
                      aria-label={m.calendar_tasks_count({ count: due.length })}
                      className={cn(
                        "size-1.5 rounded-full border",
                        due.some((entry) => entry.overdue) ? "border-danger" : "border-muted",
                      )}
                    />
                  ) : null}
                </span>
              ) : (
                <>
                  {list.slice(0, eventLines).map((event) => (
                    <MonthChip
                      key={eventKey(event)}
                      event={event}
                      invitation={isInvitation(event)}
                    />
                  ))}
                  {due.slice(0, taskLines).map((entry) => (
                    <TaskChip key={entry.task.id} entry={entry} stacked />
                  ))}
                  {hidden > 0 ? (
                    <Link
                      to="/calendar"
                      search={(prev) => ({ ...prev, date: day, view: "day" })}
                      className="px-1.5 text-[11px] text-muted no-underline hover:text-fg"
                    >
                      {m.calendar_more({ count: hidden })}
                    </Link>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

type MonthDayProps = {
  day: string;
  selected: boolean;
  today: boolean;
  inMonth: boolean;
  describedBy: string | undefined;
  compact: boolean;
};

const MonthDay = ({ day, selected, today, inMonth, describedBy, compact }: MonthDayProps) => (
  <Link
    to="/calendar"
    search={(prev) => ({ ...prev, date: day, view: "day" })}
    aria-label={fullDay(day)}
    aria-describedby={describedBy}
    aria-current={today ? "date" : undefined}
    // Mit erzwungenen Farben der Rahmen (styles.css).
    data-on={selected || undefined}
    className={cn(
      "inline-flex size-6 items-center justify-center self-start rounded-full font-mono text-[12px] no-underline",
      inMonth ? "text-fg" : "text-muted",
      markColor({ selected, today }),
      // Am Handy stehen im Tag nur Punkte: Der ganze Tag öffnet ihn.
      compact && "pointer-coarse:after:absolute pointer-coarse:after:inset-0",
    )}
  >
    {Number(day.slice(8))}
  </Link>
);

const MonthChip = ({ event, invitation }: { event: CalendarEvent; invitation: boolean }) => {
  const { start, allDay } = eventTimes(event);
  return (
    <EventLink
      event={event}
      style={calendarColor(event)}
      className={cn(
        "flex min-w-0 items-baseline gap-1 rounded-md px-1.5 py-px text-[12px] text-fg no-underline",
        allDay ? "bg-[color-mix(in_srgb,var(--cal)_13%,var(--bg))]" : "hover:bg-hover",
        invitation && "border border-dashed border-muted",
      )}
    >
      {allDay ? null : (
        <span className="shrink-0 font-mono text-[11px] text-muted">
          {toLocal(start).slice(11, 16)}
        </span>
      )}
      <EventTitle event={event} />
    </EventLink>
  );
};
