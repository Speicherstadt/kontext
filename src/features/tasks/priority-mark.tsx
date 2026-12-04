/**
 * A task's priority on its card and in its row: arrows that differ in shape, not only in colour
 * (up twice, up once, down), with the level as their name for screen readers.
 */

import { ChevronDown, ChevronsUp, ChevronUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { PRIORITY_LABELS, type TaskPriority } from "@/lib/tasks";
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
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-flex shrink-0", tone, className)}
    >
      <Icon size={14} aria-hidden="true" />
    </span>
  );
};

/** The choices of a priority field: none first, as by default, then high to low. */
export const priorityOptions = () => [
  { value: "", label: m.tasks_priority_none() },
  ...(["high", "medium", "low"] as const).map((value) => ({
    value,
    label: PRIORITY_LABELS[value](),
  })),
];
