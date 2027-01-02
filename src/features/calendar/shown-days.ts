/** Welche Tage eine Ansicht des Kalenders zeigt und welche sie lädt. */
import { monthDays } from "@/lib/date-field";
import { addDays, weekDays } from "@/lib/jscalendar";
import { workWeek } from "@/lib/work-hours";

export type View = "day" | "week" | "workweek" | "month" | "agenda";

/** So viele Tage zeigt die Liste auf einmal. */
export const AGENDA_DAYS = 30;

const SHOWN: Record<View, (selected: string) => string[]> = {
  day: (selected) => [selected],
  week: weekDays,
  workweek: workWeek,
  month: monthDays,
  agenda: (selected) => Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(selected, i)),
};

export const shownDays = (view: View, selected: string): string[] => SHOWN[view](selected);

/** Tag und Arbeitswoche laden die ganze Woche, so wechselt die Ansicht sofort. */
export const loadedRange = (view: View, selected: string): { from: string; to: string } => {
  const days = shownDays(view === "day" || view === "workweek" ? "week" : view, selected);
  return { from: days[0]!, to: days.at(-1)! };
};
