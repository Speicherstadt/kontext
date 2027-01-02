/**
 * The small month in the calendar's sidebar: the chosen day is filled, the days the view shows are
 * tinted, today more so (DESIGN.md, „Tage im Kalender“). One stop for Tab, as the ARIA grid pattern
 * has it: the arrow keys go from day to day (up and down by a week), Page Up and Page Down to the
 * 1st of the month before or after, Enter shows the day.
 */
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { weekdayHeads } from "@/lib/format";
import { addDays, addMonths, weekStart } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";
import { markColor, useDayMarks } from "./day-marks";
import { fullDay } from "./view-title";

const monthTitle = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const WEEKDAYS = weekdayHeads(LOCALE);
/** How far each key moves: days, or months for Page Up and Page Down. */
const MOVES: Record<string, { days?: number; months?: number }> = {
  ArrowLeft: { days: -1 },
  ArrowRight: { days: 1 },
  ArrowUp: { days: -7 },
  ArrowDown: { days: 7 },
  PageUp: { months: -1 },
  PageDown: { months: 1 },
};

/** The day a key moves to from `day`, or null for any other key. */
export const dayAfterKey = (day: string, key: string): string | null => {
  const move = MOVES[key];
  if (!move) return null;
  return move.months ? addMonths(day, move.months) : addDays(day, move.days ?? 0);
};

const MonthHead = ({ month, onMonth }: { month: string; onMonth: (month: string) => void }) => (
  <div className="flex items-center justify-between">
    <span aria-live="polite" className="font-medium capitalize">
      {monthTitle.format(new Date(`${month}T12:00:00Z`))}
    </span>
    <span className="flex gap-0.5 text-muted">
      <button
        type="button"
        aria-label={m.field_date_previous_month()}
        onClick={() => onMonth(addMonths(month, -1))}
        className="tap-area flex size-7 items-center justify-center rounded-md hover:bg-hover"
      >
        <ChevronLeft size={14} />
      </button>
      <button
        type="button"
        aria-label={m.field_date_next_month()}
        onClick={() => onMonth(addMonths(month, 1))}
        className="tap-area flex size-7 items-center justify-center rounded-md hover:bg-hover"
      >
        <ChevronRight size={14} />
      </button>
    </span>
  </div>
);

type DayState = { selected: boolean; today: boolean; inMonth: boolean; shown: boolean };

/** Genau eine Farbe je Tag: `dark:` der gedämpften Tage gewönne sonst gegen die anderen. */
const dayColor = ({ selected, today, inMonth, shown }: DayState): string =>
  cn(
    // Auf dem Band hebt `--hover` nichts hervor (dunkel 1,0:1), die Farbe der Seite schon. Heute
    // behält sein Blau; kräftiger als /30 fiele die Zahl darauf unter 4,5:1.
    !selected && (today ? "hover:bg-accent/30" : shown ? "hover:bg-bg" : "hover:bg-hover"),
    // Other months' days dimmed as far as WCAG AA's 4.5:1 allows, also on the tint (4.6:1, dark 4.9:1).
    markColor({ selected, today }) ?? (inMonth ? "text-fg" : "text-muted dark:text-muted/80"),
  );

type DayProps = DayState & { day: string; tabStop: boolean; describedBy: string | undefined };

const MiniDay = ({ day, tabStop, describedBy, ...state }: DayProps) => (
  <Link
    to="/calendar"
    search={(prev) => ({ ...prev, date: day })}
    data-mini-day={day}
    tabIndex={tabStop ? 0 : -1}
    aria-label={fullDay(day)}
    aria-describedby={describedBy}
    aria-current={state.today ? "date" : undefined}
    // Mit erzwungenen Farben der Rahmen (styles.css); aria-current meint hier heute.
    data-on={state.selected || undefined}
    className={cn(
      "flex h-7 items-center justify-center rounded-md font-mono no-underline pointer-coarse:h-11",
      dayColor(state),
    )}
  >
    {Number(day.slice(8))}
  </Link>
);

/** Ein Band über die gezeigten Tage, rund nur an seinen Enden und am Rand des Blatts. */
const bandClass = (shown: Set<string>, day: string, column: number): string | undefined =>
  shown.has(day)
    ? cn(
        "bg-accent/10",
        (column === 0 || !shown.has(addDays(day, -1))) && "rounded-l-md",
        (column === 6 || !shown.has(addDays(day, 1))) && "rounded-r-md",
      )
    : undefined;

/**
 * Der Fokus geht zum Tab-Stopp: nach einer Taste (`moved`), und wenn er im Blatt war (`held`), mit
 * „Heute“ und wenn sein Tag aus dem Blatt fiel. `held` steht dann noch, denn React meldet kein
 * `blur` für ein Element, das es selbst entfernt.
 */
const useDayFocus = (tabStop: string, resets: number) => {
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const held = useRef(false);
  const seen = useRef(resets);
  useEffect(() => {
    const back = seen.current !== resets;
    seen.current = resets;
    const lost = document.activeElement === document.body;
    if (!moved.current && !(held.current && (back || lost))) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-mini-day="${tabStop}"]`)?.focus();
  });
  return { grid, moved, held };
};

type Props = {
  selected: string;
  today: string;
  /** Die Tage, die die Ansicht daneben zeigt; leer, wenn es das ganze Blatt wäre (Monat). */
  shown: string[];
  /** Steigt mit jedem „Heute“; dann zeigt der kleine Monat wieder heute. */
  resets: number;
};

export const MiniMonth = ({ selected, today, shown, resets }: Props) => {
  const [month, setMonth] = useState(`${selected.slice(0, 7)}-01`);
  const first = weekStart(month);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const band = new Set(shown);
  const { hints, describedBy } = useDayMarks({ selected, today });
  // The one day Tab stops at: the one the arrows went to, else the shown day, else the 1st.
  const [current, setCurrent] = useState<string | null>(null);
  // A day chosen another way (clicked, or from the URL) is where the arrows start again, in its
  // month. Not by a `key` on the small month: a new one would drop the focus.
  const [chosen, setChosen] = useState(selected);
  if (chosen !== selected) {
    setChosen(selected);
    setCurrent(null);
    setMonth(`${selected.slice(0, 7)}-01`);
  }
  // „Heute“ gilt auch, wenn heute schon gewählt ist und nur der kleine Monat weitergeblättert war.
  const [seenResets, setSeenResets] = useState(resets);
  if (seenResets !== resets) {
    setSeenResets(resets);
    setCurrent(today);
    setMonth(`${today.slice(0, 7)}-01`);
  }
  const tabStop = [current, selected].find((day) => day && cells.includes(day)) ?? month;
  const { grid, moved, held } = useDayFocus(tabStop, resets);
  const onKeyDown = (event: KeyboardEvent) => {
    const next = dayAfterKey(tabStop, event.key);
    if (!next) return;
    event.preventDefault();
    moved.current = true;
    setCurrent(next);
    if (next.slice(0, 7) !== month.slice(0, 7)) setMonth(`${next.slice(0, 7)}-01`);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <MonthHead month={month} onMonth={setMonth} />
      {hints}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the arrow keys of the days inside */}
      <div
        ref={grid}
        onKeyDown={onKeyDown}
        onFocus={() => {
          held.current = true;
        }}
        onBlur={() => {
          held.current = false;
        }}
        className="grid grid-cols-7 gap-y-0.5 text-center text-[12px]"
      >
        {WEEKDAYS.map((day) => (
          <span key={day} className="py-1 text-muted">
            {day}
          </span>
        ))}
        {cells.map((day, index) => (
          <span
            key={day}
            data-shown={band.has(day) || undefined}
            className={bandClass(band, day, index % 7)}
          >
            <MiniDay
              day={day}
              selected={day === selected}
              today={day === today}
              inMonth={day.slice(0, 7) === month.slice(0, 7)}
              shown={band.has(day)}
              tabStop={day === tabStop}
              describedBy={describedBy(day)}
            />
          </span>
        ))}
      </div>
    </div>
  );
};
