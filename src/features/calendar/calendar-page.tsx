/**
 * The calendar: on the desktop day, week, work week, month or list with a sidebar (month, calendars, open
 * invitations); on a phone one day with a strip of the week above it, the month, or the list.
 */

import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Printer,
  Search as SearchIcon,
  Settings2,
} from "lucide-react";
import { useReducer, useState } from "react";
import { SearchField } from "@/components/search-field";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/components/use-media-query";
import { useSearchWords } from "@/components/use-search-words";
import { useMe } from "@/directory/queries";
import { cn } from "@/lib/cn";
import { movePatch } from "@/lib/event-form";
import {
  addDays,
  addMonths,
  type CalendarEvent,
  dateKey,
  eventTimes,
  findLinkedEvent,
  isoWeek,
  toLocal,
  weekDays,
} from "@/lib/jscalendar";
import { calendarTasks } from "@/lib/task-context";
import { m } from "@/paraglide/messages";
import { useTasks } from "../tasks/queries";
import { AgendaView } from "./agenda-view";
import { useBirthdayEvents } from "./birthdays";
import { useCalendarKeys } from "./calendar-keys";
import { CalendarList, CalendarsDialog } from "./calendar-list";
import { DayStrip } from "./day-strip";
import { DeviceEventsNote } from "./device-events-note";
import { EventDialog } from "./event-dialog";
import { EventSearchResults } from "./event-search";
import { MiniMonth } from "./mini-month";
import { MonthView } from "./month-view";
import { useEventMutations } from "./mutations";
import { printCalendar } from "./print-calendar";
import {
  type CalendarRef,
  calendarOf,
  isInvitation,
  mayEdit,
  useEvents,
  useMyAddresses,
} from "./queries";
import { AGENDA_DAYS, loadedRange, shownDays, type View } from "./shown-days";
import { useTasksShown } from "./task-chip";
import { TodayButton } from "./today-button";
import type { Moved } from "./use-drag";
import { viewTitle } from "./view-title";
import { WeekGrid } from "./week-grid";
import { useWorkHours } from "./work-hours-setting";

type Search = {
  date?: string;
  view?: View;
  event?: string;
  account?: string;
  start?: string;
  end?: string;
  editor?: "edit" | "copy";
  q?: string;
};

const VIEWS: [View, () => string][] = [
  ["day", m.calendar_day],
  ["week", m.calendar_week],
  ["workweek", m.calendar_work_week],
  ["month", m.calendar_month],
  ["agenda", m.calendar_agenda],
];

const move = (view: View, selected: string, direction: 1 | -1): string => {
  if (view === "month") return addMonths(selected, direction);
  return addDays(selected, direction * { day: 1, week: 7, workweek: 7, agenda: AGENDA_DAYS }[view]);
};

/** Über der Ansicht: dass ohne Netz nicht alle Termine da sind. */
const DeviceNote = ({
  calendars,
  view,
  day,
}: {
  calendars: CalendarRef[];
  view: View;
  day: string;
}) => {
  // Der Tag lädt seine Woche mit, die Arbeitswoche das Wochenende; gemeint sind nur die gezeigten.
  const shown = shownDays(view, day);
  return <DeviceEventsNote calendars={calendars} from={shown[0]!} to={shown.at(-1)!} />;
};

/**
 * Am unteren Rand über der Ansicht, ohne Platz zu nehmen: Sonst rückte die Zeitleiste unter der Maus
 * weg, sobald die Termine da sind, und ein Klick träfe eine andere Stunde.
 */
const Loading = () => (
  <div className="pointer-events-none relative z-20 h-0 shrink-0">
    <p className="absolute bottom-4 left-1/2 m-0 -translate-x-1/2 rounded-full border border-border bg-bg px-3 py-1 text-[13px] text-muted shadow-sm">
      {m.common_loading()}
    </p>
  </div>
);

/** In der Seitenleiste: die ersten offenen Einladungen des gezeigten Zeitraums. */
const OpenInvitations = ({ invitations }: { invitations: CalendarEvent[] }) => (
  <div className="mt-auto flex flex-col gap-2 rounded-xl border border-border bg-bg px-3.5 py-3">
    <span className="text-[12px] text-muted">
      {invitations.length === 1 ? "1 offene Einladung" : `${invitations.length} offene Einladungen`}
    </span>
    {invitations.slice(0, 3).map((event) => (
      <Link
        key={event.id}
        to="/calendar"
        search={(prev) => ({ ...prev, event: event.id })}
        className="flex flex-col text-fg no-underline"
      >
        <span className="font-medium">{event.title}</span>
        <span className="text-[13px] text-muted">
          {toLocal(eventTimes(event).start).slice(0, 16).replace("T", " ")}
        </span>
      </Link>
    ))}
  </div>
);

const weekFrom = (first: string): string[] =>
  Array.from({ length: 7 }, (_, index) => addDays(first, index));

const isWeek = (view: View): boolean => view === "week" || view === "workweek";

const useIsPhone = (): boolean => useMediaQuery("(max-width: 767px)");

/** „+“ unten rechts, solange die Seitenleiste mit ihrem Knopf fehlt (unter `lg`). */
const FloatingNewEvent = ({ selected }: { selected: string }) => {
  const finger = useMediaQuery("(pointer: coarse)");
  return (
    // Bei Touch kein Hinweis: Nach Enter im Dialog bliebe er über dem Knopf stehen.
    <Tooltip label={finger ? undefined : m.calendar_new()} shortcut="newEvent" side="top">
      <Link
        to="/calendar"
        search={(prev) => ({ ...prev, event: "new", start: `${selected}T09:00` })}
        aria-label={m.calendar_new()}
        className="fixed right-5 bottom-[calc(6rem+var(--keyboard-height,0px))] z-30 flex size-14 items-center justify-center rounded-2xl bg-primary text-onprimary shadow-lg md:bottom-[calc(1.25rem+var(--keyboard-height,0px))] lg:hidden"
      >
        <Plus size={24} />
      </Link>
    </Tooltip>
  );
};

export const CalendarPage = ({ search }: { search: Search }) => {
  const today = dateKey(new Date());
  const selected = search.date ?? today;
  const phone = useIsPhone();
  // A phone has no room for five or seven columns: either week becomes the day.
  const chosen = search.view ?? (phone ? "day" : "week");
  const view: View = phone && isWeek(chosen) ? "day" : chosen;
  const days = shownDays(view, selected);
  const workHours = useWorkHours();
  const { from, to } = loadedRange(view, selected);
  const { data: stored, calendars, isPending } = useEvents(from, to);
  const birthdays = useBirthdayEvents(from, to);
  const events = birthdays.length ? [...stored, ...birthdays] : stored;
  const [managing, setManaging] = useState(false);
  /** Zählt jedes „Heute“: Ist heute schon gewählt, ändert sich sonst nichts für den kleinen Monat. */
  const [resets, resetMonth] = useReducer((count: number) => count + 1, 0);
  const [words, setWords] = useSearchWords(search.q);
  /** Phone: the search field shows after a tap on the magnifier. */
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = () => {
    setWords("");
    setSearchOpen(false);
  };
  const me = useMe();
  const { tasks: allTasks } = useTasks();
  const tasks = useTasksShown() ? calendarTasks(allTasks, me, today) : [];
  const mine = useMyAddresses();
  const { move: moveEvent } = useEventMutations();
  const toast = useToast();
  const navigate = useNavigate();
  const go = (patch: Partial<Search>) =>
    void navigate({ to: "/calendar", search: (prev) => ({ ...prev, ...patch }) });
  // The month as a month; the day with its week; the list's next seven days (what it has loaded).
  const print = () =>
    void printCalendar({
      kind: view === "month" ? "month" : "week",
      days: view === "month" ? [selected] : view === "agenda" ? weekFrom(from) : weekDays(selected),
      events,
      calendars,
    });
  const step = (direction: 1 | -1) => go({ date: move(view, selected, direction) });
  useCalendarKeys({ selected, phone, go, step, print, resetMonth });

  const canMove = (event: CalendarEvent) =>
    mayEdit(calendarOf(calendars, event), event, mine) && !eventTimes(event).allDay;
  const onMove = ({ event, start, end, resized }: Moved) =>
    moveEvent.mutate(
      {
        event,
        start,
        end,
        patch: movePatch(event, start, resized ? end : undefined),
      },
      {
        onSuccess: () => toast.show(m.calendar_moved()),
        onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
      },
    );

  const invited = (event: CalendarEvent) => isInvitation(calendars, event, mine);
  const invitations = events.filter(invited);
  const open = search.event
    ? findLinkedEvent(events, search.event, search.account, selected)
    : undefined;

  const header = (
    <div className="flex min-h-16 shrink-0 flex-wrap items-center gap-3 border-b border-border px-4 py-2 md:px-5">
      <h1 className="m-0 text-[22px] font-semibold capitalize md:text-[18px]">
        {viewTitle(view === "month", selected, days)}
      </h1>
      {view === "day" || isWeek(view) ? (
        <span className="text-[13px] text-muted">
          {m.calendar_week_number({ week: isoWeek(selected) })}
        </span>
      ) : null}
      <div className="flex-1" />
      <SearchField
        label={m.calendar_search()}
        value={words}
        onChange={setWords}
        className={cn(
          "order-last w-full md:order-none md:flex md:h-8 md:w-52",
          searchOpen || words ? "flex" : "hidden",
        )}
      />
      <Button
        variant="ghost"
        size="iconSm"
        aria-label={m.calendar_search()}
        aria-expanded={searchOpen}
        onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
        className="md:hidden"
      >
        <SearchIcon size={16} />
      </Button>
      <Button
        variant="ghost"
        size="iconSm"
        aria-label={m.calendar_print()}
        title={m.calendar_print()}
        shortcut="print"
        onClick={print}
        className="hidden md:inline-flex"
      >
        <Printer size={16} />
      </Button>
      <Button
        variant="ghost"
        size="iconSm"
        aria-label={m.calendar_manage()}
        title={m.calendar_manage()}
        onClick={() => setManaging(true)}
        className="lg:hidden"
      >
        <Settings2 size={16} />
      </Button>
      <div className="flex items-center gap-1">
        <Button asChild variant="ghost" size="iconSm" aria-label={m.calendar_prev()}>
          <Link to="/calendar" search={(prev) => ({ ...prev, date: move(view, selected, -1) })}>
            <ChevronLeft size={16} />
          </Link>
        </Button>
        <TodayButton onToday={resetMonth} />
        <Button asChild variant="ghost" size="iconSm" aria-label={m.calendar_next()}>
          <Link to="/calendar" search={(prev) => ({ ...prev, date: move(view, selected, 1) })}>
            <ChevronRight size={16} />
          </Link>
        </Button>
      </div>
      <nav
        aria-label={m.calendar_views()}
        className="segments order-last flex w-full gap-1 rounded-[10px] bg-subtle p-1 md:order-none md:w-auto"
      >
        {VIEWS.filter(([value]) => !(phone && isWeek(value))).map(([value, label]) => (
          <Link
            key={value}
            to="/calendar"
            search={(prev) => ({ ...prev, view: value })}
            aria-current={view === value ? "page" : undefined}
            className={cn(
              "tap-area flex h-7 flex-1 items-center justify-center rounded-md px-3 text-[13px] no-underline md:h-6 md:flex-none",
              view === value ? "bg-bg text-fg shadow-sm" : "text-muted hover:text-fg",
            )}
          >
            {label()}
          </Link>
        ))}
      </nav>
    </div>
  );

  const body =
    view === "month" ? (
      <MonthView
        selected={selected}
        today={today}
        events={events}
        tasks={tasks}
        isInvitation={invited}
        compact={phone}
      />
    ) : view === "agenda" ? (
      <AgendaView days={days} today={today} events={events} tasks={tasks} isInvitation={invited} />
    ) : (
      <WeekGrid
        days={days}
        selected={selected}
        events={events}
        tasks={tasks}
        isInvitation={invited}
        showDayHeader={!phone}
        canMove={canMove}
        onMove={onMove}
        workHours={workHours}
      />
    );

  return (
    <>
      <aside className="hidden h-full w-sidebar shrink-0 flex-col gap-6 overflow-y-auto border-r border-border bg-side p-4 lg:flex">
        <Button
          asChild
          variant="primary"
          className="h-9"
          title={m.calendar_new()}
          shortcut="newEvent"
        >
          <Link
            to="/calendar"
            search={(prev) => ({ ...prev, event: "new", start: `${selected}T09:00` })}
          >
            {m.calendar_new()}
          </Link>
        </Button>
        <MiniMonth
          selected={selected}
          today={today}
          shown={view === "month" ? [] : days}
          resets={resets}
        />
        <CalendarList onManage={() => setManaging(true)} />
        {invitations.length > 0 ? <OpenInvitations invitations={invitations} /> : null}
      </aside>
      <main className="flex h-full min-w-0 flex-1 flex-col">
        {header}
        {words.trim() ? (
          <EventSearchResults words={words} onPick={closeSearch} />
        ) : (
          <>
            {phone && view === "day" ? (
              <DayStrip week={weekDays(selected)} selected={selected} today={today} />
            ) : null}
            <DeviceNote calendars={calendars} view={view} day={selected} />
            {body}
            {isPending ? <Loading /> : null}
          </>
        )}
        <FloatingNewEvent selected={selected} />
        <TabBar />
      </main>
      {search.event ? (
        <EventDialog
          key={`${search.account ?? ""}/${search.event}`}
          eventId={search.event}
          event={open}
          start={search.start}
          end={search.end}
          editor={search.editor}
        />
      ) : null}
      <CalendarsDialog open={managing} onOpenChange={setManaging} />
    </>
  );
};
