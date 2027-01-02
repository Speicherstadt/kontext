/**
 * „Heute“, „Ausgewählt“ und „Hat Termine“ an einem Tag für Screenreader. `aria-current` allein
 * reicht nicht: Der Router setzt es am Link des gewählten Tages auf „page“ und überschreibt dabei
 * `date` (heute).
 */
import { type ReactNode, useId } from "react";
import { m } from "@/paraglide/messages";

type Marks = {
  /** Die Texte, auf die `describedBy` zeigt; einmal neben die Tage. */
  hints: ReactNode;
  describedBy: (day: string) => string | undefined;
};

type Days = { selected?: string; today: string; busy?: ReadonlySet<string> };

export const useDayMarks = ({ selected, today, busy }: Days): Marks => {
  const id = useId();
  const marks = [
    { id: `${id}today`, on: (day: string) => day === today, text: m.calendar_today() },
    { id: `${id}selected`, on: (day: string) => day === selected, text: m.calendar_selected_day() },
    {
      id: `${id}busy`,
      on: (day: string) => busy?.has(day) ?? false,
      text: m.calendar_has_events(),
    },
  ];
  return {
    hints: marks.map((mark) => (
      <span key={mark.id} id={mark.id} hidden>
        {mark.text}
      </span>
    )),
    describedBy: (day) =>
      marks
        .filter((mark) => mark.on(day))
        .map((mark) => mark.id)
        .join(" ") || undefined,
  };
};

/**
 * Gefüllt heißt überall gewählt, blau getönt heute (DESIGN.md, „Tage im Kalender“); undefined für
 * jeden anderen Tag. Erzwungene Farben kennen kein Blau: Dort ist heute unterstrichen.
 */
export const markColor = ({ selected, today }: { selected: boolean; today: boolean }) => {
  if (selected)
    return today
      ? "bg-accent-fill font-medium text-white"
      : "bg-primary font-medium text-onprimary";
  return today ? "bg-accent/24 font-semibold text-today-ink forced-colors:underline" : undefined;
};
