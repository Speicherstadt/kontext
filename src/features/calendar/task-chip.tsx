/**
 * A task due on a day, among the appointments: a ring to tick it off (with "Rückgängig"), its
 * title opening it in the tasks app; overdue ones on today, in red. Shown unless switched off
 * under "Meine Kalender" ("tasks" in the hidden calendars). A right-click opens the task's menu, as
 * in the tasks app (task-menu.tsx).
 */
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import type { DayTask } from "@/lib/task-context";
import { m } from "@/paraglide/messages";
import { useTaskActions } from "../tasks/queries";
import { TaskContextMenu } from "../tasks/task-menu";
import { ShowMenu } from "./calendar-menu";
import { setCalendarHidden, useHiddenCalendars } from "./hidden-calendars";

const TASKS_KEY = "tasks";

export const useTasksShown = (): boolean => !useHiddenCalendars().has(TASKS_KEY);

/** The box to show or hide tasks, below the calendars; in the sidebar also on right-click. */
export const TasksToggle = ({ menu = false }: { menu?: boolean }) => {
  const shown = useTasksShown();
  const show = (next: boolean) => setCalendarHidden(TASKS_KEY, !next);
  const nameId = useId();
  const hintId = useId();
  // Der Hinweis steht im Label, damit die ganze Zeile klickbar bleibt; Name und Beschreibung
  // der Checkbox kommen deshalb über IDs, nicht aus dem Label.
  const row = (
    <label className="flex min-h-8 pointer-coarse:min-h-11 items-center gap-2.5">
      <Checkbox
        checked={shown}
        onChange={(e) => show(e.target.checked)}
        aria-labelledby={nameId}
        aria-describedby={hintId}
      />
      <span className="flex min-w-0 flex-col leading-tight">
        <span id={nameId} className="truncate">
          {m.calendar_tasks()}
        </span>
        <span id={hintId} className="truncate text-[12px] text-muted">
          {m.calendar_tasks_hint()}
        </span>
      </span>
    </label>
  );
  return menu ? (
    <ShowMenu name={m.calendar_tasks()} shown={shown} onShown={show}>
      {row}
    </ShowMenu>
  ) : (
    row
  );
};

export const TaskChip = ({
  entry,
  size = "sm",
  stacked = false,
}: {
  entry: DayTask;
  /** "sm" in the grids, "md" in the list. */
  size?: "sm" | "md";
  /**
   * One of rows right under each other (the all-day row, a month's day): on a phone each row is a
   * touch target of 24 px at least (WCAG 2.5.8). A task at its time in the grid has room around it.
   */
  stacked?: boolean;
}) => {
  const touch = size === "sm" && stacked;
  const { task, overdue } = entry;
  const actions = useTaskActions();
  const toast = useToast();
  const complete = async () => {
    try {
      await actions.update(task.id, { status: "done" });
      toast.show(m.calendar_task_done({ title: task.title }), "info", {
        undo: () => actions.update(task.id, { status: task.status }),
      });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  return (
    <TaskContextMenu task={task}>
      <span
        className={cn(
          "group flex min-w-0 items-center gap-1.5 rounded-md text-fg",
          size === "sm"
            ? "px-1 py-px text-[12px]"
            : "-ml-[5px] flex-1 text-[14px] font-medium pointer-coarse:min-h-11",
          touch && "max-md:min-h-7",
        )}
      >
        {/* The ring is small in the grids; the button around it is larger to hit, so a click
          just beside it ticks off rather than opens the task. */}
        <Tooltip label={m.tasks_complete()}>
          <button
            type="button"
            onClick={() => void complete()}
            aria-label={m.tasks_toggle_done({ title: task.title })}
            className={cn(
              "group/done flex shrink-0 items-center justify-center",
              size === "sm"
                ? "-mx-1.5 -my-1 px-1.5 py-1"
                : "-m-2 p-2 pointer-coarse:-mx-3 pointer-coarse:my-0 pointer-coarse:self-stretch pointer-coarse:px-3",
              touch && "max-md:my-0 max-md:self-stretch max-md:py-0",
            )}
          >
            <span
              className={cn(
                "flex items-center justify-center rounded-full border-[1.5px] text-success group-hover/done:border-success group-hover/done:bg-success/10",
                size === "sm" ? "size-3.5" : "size-[18px]",
                overdue ? "border-danger" : "border-muted",
              )}
            >
              {/* Deckkraft statt durchsichtiger Farbe: Erzwungene Farben machten den Haken sonst sichtbar. */}
              <Check
                size={size === "sm" ? 10 : 12}
                className="opacity-0 group-hover/done:opacity-100"
              />
            </span>
          </button>
        </Tooltip>
        <Link
          to="/tasks"
          search={{ task: task.id }}
          className={cn(
            "flex min-w-0 flex-1 items-baseline gap-1 text-inherit no-underline hover:underline",
            touch && "max-md:self-stretch max-md:items-center",
            size === "md" && "pointer-coarse:self-stretch pointer-coarse:items-center",
          )}
        >
          {task.dueTime && !overdue && size === "sm" ? (
            <span className="shrink-0 font-mono text-[11px] text-muted">{task.dueTime}</span>
          ) : null}
          <span className={cn("truncate", overdue && size === "sm" && "text-danger")}>
            {task.title}
          </span>
          {/* In the narrow grids red says it; the word is for screen readers there. */}
          {overdue ? (
            <span
              className={cn(
                "shrink-0 text-[11px] font-medium text-danger",
                size === "sm" && "sr-only",
              )}
            >
              {m.calendar_task_overdue()}
            </span>
          ) : null}
        </Link>
      </span>
    </TaskContextMenu>
  );
};
