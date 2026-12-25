/** Pieces the planning panel shares on desktop and phone: statuses, the clash line, suggestions. */
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import type { BusyStatus, PersonStatus, Slot } from "@/lib/availability";
import { addDays } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { slotLabel, whenLabel } from "@/lib/planning";
import { m } from "@/paraglide/messages";
import type { PlanningRow } from "./use-planning";

export const statusText = (status: PersonStatus, day: string): string => {
  if (status.kind === "free") return m.availability_free();
  if (status.kind === "unknown") return m.availability_unknown();
  if (status.kind === "unavailable") return m.availability_outside_working_hours();
  const time = whenLabel(status.until, day);
  return status.tentative
    ? m.availability_tentative_until({ time })
    : m.availability_busy_until({ time });
};

export const STATUS_TONE: Record<PersonStatus["kind"], string> = {
  free: "text-success",
  busy: "text-warn",
  unavailable: "text-muted",
  unknown: "text-muted",
};

/** Balkenstil: voll für belegt, dunkel schraffiert für vielleicht, hell schraffiert für außerhalb der Arbeitszeit. */
export const barStyle = (status: BusyStatus): CSSProperties => {
  if (status === "tentative") {
    return {
      background: "repeating-linear-gradient(135deg, var(--muted) 0 3px, var(--subtle) 3px 6px)",
    };
  }
  if (status === "unavailable") {
    return {
      background: "repeating-linear-gradient(45deg, var(--border) 0 3px, var(--subtle) 3px 6px)",
    };
  }
  return { background: "var(--muted)" };
};

const firstName = (row: PlanningRow) => row.name.split(" ")[0] ?? row.name;

const list = new Intl.ListFormat(LOCALE, { type: "conjunction" });

/** "Anna ist zu dieser Zeit belegt." / "Anna ist außerhalb der Arbeitszeit." oder alle frei. */
export const clashText = (busy: PlanningRow[]): string => {
  if (!busy.length) return m.availability_all_free();
  const others = busy.filter((row) => !row.isMe);
  if (!others.length) {
    return busy.every((row) => row.status.kind === "unavailable")
      ? m.availability_unavailable_me()
      : m.availability_conflict_me();
  }
  const names = list.format(others.map(firstName));
  if (others.every((row) => row.status.kind === "unavailable")) {
    return others.length === 1
      ? m.availability_unavailable_one({ names })
      : m.availability_unavailable_many({ names });
  }
  return others.length === 1
    ? m.availability_conflict({ names })
    : m.availability_conflict_many({ names });
};

/** Nothing while the times are loading: "everyone is free" must not show before it is known. */
export const Clash = ({ busy, pending }: { busy: PlanningRow[]; pending: boolean }) =>
  pending ? null : (
    <span
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 text-[13px] ${busy.length ? "text-warn" : "text-success"}`}
    >
      {busy.length ? <AlertTriangle size={16} aria-hidden="true" /> : null}
      {clashText(busy)}
    </span>
  );

export const Suggestions = ({
  slots,
  day,
  onPick,
  size = "sm",
}: {
  slots: Slot[];
  day: string;
  onPick: (slot: Slot) => void;
  size?: "sm" | "md";
}) =>
  slots.length ? (
    <ul
      aria-label={m.availability_suggestions()}
      className="m-0 flex list-none flex-wrap gap-1.5 p-0"
    >
      {slots.map((slot) => (
        <li key={slot.start}>
          <Button size={size} onClick={() => onPick(slot)} className="text-fg">
            {slotLabel(slot, day)}
          </Button>
        </li>
      ))}
    </ul>
  ) : (
    <span className="text-[13px] text-muted">{m.availability_no_suggestion()}</span>
  );

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});

/** "Di., 27.10." for a local day key. */
export const dayTitle = (day: string): string => dayFormat.format(new Date(`${day}T12:00:00Z`));

export const DayNav = ({ day, onDay }: { day: string; onDay: (day: string) => void }) => (
  <div className="flex items-center gap-2">
    <Button
      size="iconSm"
      aria-label={m.availability_prev_day()}
      onClick={() => onDay(addDays(day, -1))}
    >
      <ChevronLeft size={16} />
    </Button>
    <span className="min-w-[150px] text-center text-[14px] font-medium">
      {m.availability_day({ day: dayTitle(day) })}
    </span>
    <Button
      size="iconSm"
      aria-label={m.availability_next_day()}
      onClick={() => onDay(addDays(day, 1))}
    >
      <ChevronRight size={16} />
    </Button>
  </div>
);

/** Hour marks of the span shown: every hour, or every other one where space is short. */
export const hourMarks = (startHour: number, endHour: number, every = 1): number[] =>
  Array.from({ length: endHour - startHour }, (_, i) => startHour + i).filter(
    (hour) => (hour - startHour) % every === 0,
  );
