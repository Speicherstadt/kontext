/**
 * Die Priorität einer Aufgabe auf Karte und Zeile: Pfeile, die sich in der Form unterscheiden,
 * nicht nur in der Farbe (zweimal hoch, einmal hoch, runter), mit der Stufe als Namen für
 * Screenreader.
 */

import { ChevronDown, ChevronsUp, ChevronUp } from "lucide-react";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { PRIORITY_LABELS, TASK_PRIORITIES, type TaskPriority } from "@/lib/tasks";
import { m } from "@/paraglide/messages";

const MARKS = {
  high: { Icon: ChevronsUp, tone: "text-red-600 dark:text-red-400" },
  medium: { Icon: ChevronUp, tone: "text-amber-600 dark:text-amber-400" },
  low: { Icon: ChevronDown, tone: "text-muted" },
} as const;

export const PriorityMark = ({
  priority,
  className,
}: {
  priority: TaskPriority | null;
  className?: string;
}) => {
  if (!priority) return null;
  const { Icon, tone } = MARKS[priority];
  const label = m.tasks_priority_mark({ level: PRIORITY_LABELS[priority]() });
  return (
    <span role="img" aria-label={label} className={cn("inline-flex shrink-0", tone, className)}>
      <Icon size={14} aria-hidden="true" />
    </span>
  );
};

/** Die Auswahl eines Prioritätsfelds: zuerst ohne, wie vorgegeben, dann von hoch nach niedrig. */
const priorityOptions = () => [
  { value: "", label: m.tasks_priority_none() },
  ...TASK_PRIORITIES.map((value) => ({
    value,
    label: PRIORITY_LABELS[value](),
  })),
];

/** Das Feld „Priorität“ in der Aufgabe und im Dialog „Neue Aufgabe“. */
export const PriorityField = ({
  value,
  onChange,
}: {
  value: TaskPriority | null;
  onChange: (priority: TaskPriority | null) => void;
}) => (
  <Label>
    {m.tasks_priority()}
    <Select
      value={value ?? ""}
      onValueChange={(priority) => onChange((priority || null) as TaskPriority | null)}
      options={priorityOptions()}
    />
  </Label>
);
