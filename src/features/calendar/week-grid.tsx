/** The time grid for one, five or seven days: all-day row, hours, events side by side, now line. */
import { Link } from "@tanstack/react-router";
import { type DOMAttributes, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  type CalendarEvent,
  dateKey,
  eventKey,
  eventSpan,
  eventTimes,
  locationName,
  minutesInDay,
  onDay,
  placeInColumns,
  type Span,
  timeLabel,
} from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { type DayTask, dueMinutes, tasksOnDay } from "@/lib/task-context";
import { DEFAULT_WORK_HOURS, offHours, type WorkHours } from "@/lib/work-hours";
import { m } from "@/paraglide/messages";
import { EventLink } from "./event-link";
import { EventMenu } from "./event-menu";
import { calendarColor, eventClass } from "./event-style";
import { EventTitle } from "./event-title";
import { eventSearch } from "./queries";
import { TaskChip } from "./task-chip";
import { type DragPreview as Dropped, type Moved, useDragEvents } from "./use-drag";
import { NewSlot, useDragCreate } from "./use-drag-create";
import { dayTitle } from "./view-title";

export const HOUR_HEIGHT = 56;

/** The hours of a day as labels, so they can serve as stable keys. */
const HOURS = Array.from({ length: 24 }, (_, hour) => ({ hour, label: timeLabel(hour * 60) }));

/**
 * The time grid scrolls, the header and all-day rows above it don't: both keep room for a
 * scrollbar, so their columns stay above the grid's instead of shifting by its width. The gutter
 * needs an overflow other than visible, which lets a flex item shrink below its content: the rows
 * don't shrink, so a long all-day row in a low window doesn't cut off the header.
 */
const GUTTER = "[scrollbar-gutter:stable]";
const FIXED_ROW = cn("grid shrink-0 overflow-y-hidden border-b border-border", GUTTER);

/** The line at each full hour; the shading outside working hours draws it too, as it starts on one. */
const HOUR_LINES = {
  backgroundImage: "linear-gradient(var(--border) 1px, transparent 1px)",
  backgroundSize: `100% ${HOUR_HEIGHT}px`,
};

const dayName = new Intl.DateTimeFormat(LOCALE, { weekday: "short", timeZone: "UTC" });

const useNow = (): Date => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
};

type Props = {
  days: string[];
  events: CalendarEvent[];
  /** Tasks due: at their time in the grid, without one with the all-day appointments. */
  tasks?: DayTask[];
  /** Events the user still has to answer are drawn dashed. */
  isInvitation: (event: CalendarEvent) => boolean;
  /** The row with weekday and date; the phone shows its own strip instead. */
  showDayHeader?: boolean;
  /** Events the user may drag to another time (their own). */
  canMove?: (event: CalendarEvent) => boolean;
  onMove?: (moved: Moved) => void;
  /** The grid starts at their beginning and shades the hours outside them. */
  workHours?: WorkHours;
};

/** How much room a task due at a time takes in the grid; it has a moment, not a length. */
const TASK_MINUTES = 30;

type GridItem = { kind: "event"; event: CalendarEvent } | { kind: "task"; entry: DayTask };

/** A day's timed events and the tasks due at a time, placed side by side where they overlap. */
const placeDay = (events: CalendarEvent[], tasks: DayTask[], day: string) =>
  placeInColumns<GridItem>([
    ...events.map(
      (event): Span<GridItem> => ({ ...eventSpan(event, day, 24), item: { kind: "event", event } }),
    ),
    ...tasks.flatMap((entry): Span<GridItem>[] => {
      const top = dueMinutes(entry);
      return top === null
        ? []
        : [{ item: { kind: "task", entry }, top, bottom: Math.min(top + TASK_MINUTES, 1440) }];
    }),
  ]);

/** Only events within one day can be dragged; longer ones are changed in the dialog. */
const withinDay = (event: CalendarEvent): boolean => {
  const { start, end } = eventTimes(event);
  return dateKey(start) === dateKey(new Date(end.getTime() - 1));
};

export const WeekGrid = ({
  days,
  events,
  tasks = [],
  isInvitation,
  showDayHeader = true,
  canMove = () => false,
  onMove = () => {},
  workHours = DEFAULT_WORK_HOURS,
}: Props) => {
  const now = useNow();
  const scroller = useRef<HTMLDivElement>(null);
  const { preview, handlers } = useDragEvents(HOUR_HEIGHT, scroller, onMove);
  const dragged = preview ? events.find((event) => eventKey(event) === preview.id) : undefined;
  const creating = useDragCreate(HOUR_HEIGHT, scroller);
  const today = dateKey(now);

  // Start where the working day begins.
  const { startHour } = workHours;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = startHour * HOUR_HEIGHT - 8;
  }, [startHour]);
  const shaded = offHours(workHours);

  const columns = `56px repeat(${days.length}, minmax(0, 1fr))`;
  const allDay = days.map((day) =>
    events.filter((event) => eventTimes(event).allDay && onDay(event, day)),
  );
  const dayTasks = days.map((day) => tasksOnDay(tasks, day));
  const untimedTasks = dayTasks.map((list) => list.filter((entry) => dueMinutes(entry) === null));
  const hasAllDay =
    allDay.some((list) => list.length > 0) || untimedTasks.some((list) => list.length > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(FIXED_ROW, !showDayHeader && "hidden")}
        style={{ gridTemplateColumns: columns }}
      >
        <span />
        {days.map((day) => {
          const isToday = day === today;
          return (
            <Link
              key={day}
              data-day-header={day}
              to="/calendar"
              search={(prev) => ({ ...prev, date: day, view: "day" })}
              // The row clips what lies outside the link: the focus ring sits inside it.
              className="flex items-baseline gap-1.5 border-l border-border px-2 py-2.5 text-fg no-underline focus-visible:-outline-offset-2"
            >
              <span className="text-[12px] text-muted">
                {dayName.format(new Date(`${day}T12:00:00Z`)).replace(".", "")}
              </span>
              <span
                className={cn(
                  "inline-flex size-7 items-center justify-center rounded-full text-[16px] font-medium",
                  isToday && "bg-accent-fill text-white",
                )}
              >
                {Number(day.slice(8))}
              </span>
            </Link>
          );
        })}
      </div>
      {hasAllDay ? (
        <div className={FIXED_ROW} style={{ gridTemplateColumns: columns }}>
          <span className="px-2 py-1 text-right text-[11px] leading-tight hyphens-manual text-muted">
            {m.calendar_all_day_column()}
          </span>
          {allDay.map((list, index) => (
            <div
              key={days[index]}
              className="flex min-w-0 flex-col gap-1 border-l border-border p-1"
            >
              {list.map((event) => (
                <EventChip key={eventKey(event)} event={event} invitation={isInvitation(event)} />
              ))}
              {untimedTasks[index]!.map((entry) => (
                <TaskChip key={entry.task.id} entry={entry} stacked />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div ref={scroller} className={cn("min-h-0 flex-1 overflow-y-auto max-md:pb-24", GUTTER)}>
        <div className="relative grid" style={{ gridTemplateColumns: columns }}>
          <div className="flex flex-col">
            {HOURS.map(({ hour, label }) => (
              <div
                key={label}
                className="-translate-y-[7px] px-2 text-right font-mono text-[11px] text-muted"
                style={{ height: HOUR_HEIGHT }}
              >
                {hour === 0 ? "" : label}
              </div>
            ))}
          </div>
          {days.map((day, index) => {
            const placed = placeDay(
              events.filter(
                (event) => !eventTimes(event).allDay && onDay(event, day) && event !== dragged,
              ),
              dayTasks[index]!,
              day,
            );
            const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
            return (
              <div
                key={day}
                data-day={day}
                className={cn("relative border-l border-border", weekend && "bg-side")}
                style={{ height: 24 * HOUR_HEIGHT, ...HOUR_LINES }}
                {...creating.handlers(day)}
              >
                {weekend ? null : <OffHours shaded={shaded} />}
                <HourLinks day={day} />
                {placed.map(({ item, top, height, column, columns: count }) => {
                  const box = {
                    top: (top / 60) * HOUR_HEIGHT,
                    height: Math.max((height / 60) * HOUR_HEIGHT - 3, 20),
                    left: `calc(${(column / count) * 100}% + 3px)`,
                    width: `calc(${100 / count}% - 6px)`,
                  };
                  if (item.kind === "task") {
                    return (
                      <div
                        key={item.entry.task.id}
                        data-testid="timed-task"
                        className="absolute flex items-start overflow-hidden rounded-md border border-border bg-bg py-0.5"
                        style={box}
                      >
                        <TaskChip entry={item.entry} />
                      </div>
                    );
                  }
                  const { event } = item;
                  const movable = canMove(event) && withinDay(event);
                  return (
                    <div
                      key={eventKey(event)}
                      className={cn("absolute", movable && "cursor-grab select-none")}
                      style={box}
                      {...(movable ? handlers(event, day) : {})}
                    >
                      <EventMenu event={event}>
                        <EventBlock event={event} invitation={isInvitation(event)} />
                      </EventMenu>
                      {movable ? (
                        <div
                          data-resize
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-2 cursor-row-resize"
                        />
                      ) : null}
                    </div>
                  );
                })}
                {creating.slot?.day === day ? (
                  <NewSlot slot={creating.slot} hourHeight={HOUR_HEIGHT} />
                ) : null}
                {dragged && preview?.day === day ? (
                  <DragPreview event={dragged} preview={preview} />
                ) : null}
                {day === today ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 h-0.5 bg-accent"
                    style={{ top: (minutesInDay(now, day) / 60) * HOUR_HEIGHT }}
                  >
                    <span className="absolute -top-1 -left-[5px] size-2.5 rounded-full bg-accent" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** The hours outside one's working time, shaded. */
const OffHours = ({ shaded }: { shaded: ReturnType<typeof offHours> }) =>
  shaded.map(({ top, bottom }) => (
    <div
      key={top}
      data-off-hours
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bg-side"
      style={{
        ...HOUR_LINES,
        top: (top / 60) * HOUR_HEIGHT,
        height: ((bottom - top) / 60) * HOUR_HEIGHT,
      }}
    />
  ));

/**
 * Ein Link je Stunde eines Tages: Ein Klick legt dort einen Termin zur vollen Stunde an, Ziehen
 * über sie einen für den aufgezogenen Zeitraum (use-drag-create.tsx).
 */
const HourLinks = ({ day }: { day: string }) =>
  HOURS.map(({ hour, label }) => (
    <Link
      key={label}
      to="/calendar"
      search={(prev) => ({
        ...prev,
        event: "new",
        start: `${day}T${timeLabel(hour * 60)}`,
      })}
      aria-label={`${m.calendar_new()}, ${dayTitle(day)}, ${label}`}
      tabIndex={-1}
      data-new-slot
      // Über freier Zeit der normale Zeiger wie in Kalendern üblich, keine Hand: Man klickt oder zieht.
      className="absolute inset-x-0 block cursor-default hover:bg-hover/60"
      style={{ top: hour * HOUR_HEIGHT, height: HOUR_HEIGHT }}
    />
  ));

/** Ein Termin beim Verschieben dort, wo er landen würde. */
const DragPreview = ({ event, preview }: { event: CalendarEvent; preview: Dropped }) => (
  <div
    data-testid="drag-preview"
    className="pointer-events-none absolute right-[3px] left-[3px] z-10 opacity-80 shadow-lg"
    style={{
      top: (preview.top / 60) * HOUR_HEIGHT,
      height: Math.max((preview.height / 60) * HOUR_HEIGHT - 3, 20),
    }}
  >
    <EventBlock
      event={event}
      invitation={false}
      times={[preview.top, preview.top + preview.height]}
    />
  </div>
);

const EventBlock = ({
  event,
  invitation,
  times,
  ...menu
}: {
  event: CalendarEvent;
  invitation: boolean;
  /** Minutes from–to while it is dragged. */
  times?: [number, number];
} & DOMAttributes<HTMLAnchorElement>) => {
  const { start, end } = eventTimes(event);
  const where = locationName(event);
  const from = times?.[0] ?? minutesInDay(start, dateKey(start));
  const to = times?.[1] ?? (minutesInDay(end, dateKey(new Date(end.getTime() - 1))) || 1440);
  return (
    <Link
      to="/calendar"
      search={(prev) => ({ ...prev, ...eventSearch(event) })}
      draggable={false}
      // What its right-click menu needs (EventMenu); the preview while dragging has none.
      {...menu}
      style={calendarColor(event)}
      // Nur ganze Zeilen: Was in der Höhe nicht mehr passt, bricht in eine zweite Spalte um, und die
      // liegt außerhalb (der Abstand ist breiter als der Rand, sonst ragte sie hinein). Mit diesen Maßen passen Titel, Zeit und Ort genau in eine Stunde.
      className={cn(
        "flex h-full flex-col flex-wrap gap-x-3 overflow-hidden rounded-lg px-2 py-1 text-fg no-underline *:w-full *:shrink-0",
        // Beim Ziehen bleiben Zeit und Ort oben im Blick; `hidden` hielte sie im Block fest.
        times && "overflow-clip *:nth-2:sticky *:nth-2:top-1 *:nth-3:sticky *:nth-3:top-[17px]",
        eventClass(invitation),
      )}
    >
      <EventTitle event={event} className="text-[12px] leading-tight font-medium" />
      <span className="font-mono text-[11px] leading-[13px] text-muted">
        {timeLabel(from)}–{timeLabel(to)}
      </span>
      {where ? (
        <span className="truncate text-[11px] leading-[13px] text-muted">{where}</span>
      ) : null}
    </Link>
  );
};

const EventChip = ({ event, invitation }: { event: CalendarEvent; invitation: boolean }) => (
  <EventLink
    event={event}
    style={calendarColor(event)}
    className={cn(
      "truncate rounded-md px-2 py-0.5 text-[12px] font-medium text-fg no-underline",
      eventClass(invitation),
    )}
  >
    <EventTitle event={event} />
  </EventLink>
);
