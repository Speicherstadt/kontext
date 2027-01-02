/** Über dem Zeitraster: Wochentag und Datum jeder Spalte, ein Klick öffnet den Tag. */
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import { markColor, useDayMarks } from "./day-marks";

const dayName = new Intl.DateTimeFormat(LOCALE, { weekday: "short", timeZone: "UTC" });

type Props = { days: string[]; today: string; selected?: string };

export const DayHeads = ({ days, today, selected }: Props) => {
  // Ein einzelner Tag ist immer der gewählte: Da gibt es nichts zu unterscheiden.
  const marked = days.length > 1 ? selected : undefined;
  const { hints, describedBy } = useDayMarks({ selected: marked, today });
  return (
    <>
      {hints}
      {days.map((day) => (
        <Link
          key={day}
          data-day-header={day}
          to="/calendar"
          search={(prev) => ({ ...prev, date: day, view: "day" })}
          aria-current={day === today ? "date" : undefined}
          aria-describedby={describedBy(day)}
          // Mit erzwungenen Farben der Rahmen (styles.css).
          data-on={day === marked || undefined}
          // The row clips what lies outside the link: the focus ring sits inside it.
          className="flex items-baseline gap-1.5 border-l border-border px-2 py-2.5 text-fg no-underline focus-visible:-outline-offset-2"
        >
          <span className="text-[12px] text-muted">
            {dayName.format(new Date(`${day}T12:00:00Z`)).replace(".", "")}
          </span>
          <span
            className={cn(
              "inline-flex size-7 items-center justify-center rounded-full text-[16px] font-medium",
              markColor({ selected: day === marked, today: day === today }),
            )}
          >
            {Number(day.slice(8))}
          </span>
        </Link>
      ))}
    </>
  );
};
