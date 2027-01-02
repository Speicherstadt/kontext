/**
 * One task in a list: its box to tick off, title, due date, what it is about, who does it; a
 * right-click opens its menu (task-menu.tsx).
 */
import { Link } from "@tanstack/react-router";
import { BellRing, Mail, Repeat } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
import { cn } from "@/lib/cn";
import { dueGroup, dueLabel, type Task } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { DeleteTaskButton } from "./delete-task";
import { PriorityMark } from "./priority-mark";
import { TaskContextMenu } from "./task-menu";

export const dueTone = (task: Task, today: string): string => {
  if (task.status === "done" || !task.dueDate) return "text-muted";
  const group = dueGroup(task.dueDate, today);
  return group === "overdue"
    ? "text-danger font-semibold"
    : group === "today"
      ? "text-warn"
      : "text-muted";
};

/** Die zweite Zeile: wann fällig, woher, auf welchem Board, wie weit die Checkliste ist. */
const TaskFacts = ({
  task,
  today,
  board,
  note,
}: {
  task: Task;
  today: string;
  board: string | null;
  note?: string;
}) => {
  const done = task.status === "done";
  const mail = task.links.find((link) => link.kind === "mail");
  const checked = task.checklist.filter((item) => item.done).length;
  return (
    <span className="flex min-w-0 items-center gap-2 text-[12px] text-muted">
      {done ? null : <PriorityMark priority={task.priority} />}
      {task.dueDate ? (
        <span className={cn("shrink-0 font-medium", dueTone(task, today))}>
          {dueLabel(task.dueDate, task.dueTime, today)}
        </span>
      ) : null}
      {note ? <span className="shrink-0">{note}</span> : null}
      {task.repeat && !done ? <Repeat size={12} aria-label={m.tasks_repeat()} /> : null}
      {task.remindAt && !done ? <BellRing size={12} aria-label={m.tasks_remind()} /> : null}
      {mail ? (
        <span className="flex min-w-0 items-center gap-1 truncate">
          <Mail size={12} aria-hidden="true" />
          <span className="truncate">{mail.detail || mail.label}</span>
        </span>
      ) : null}
      {board ? (
        <span className="min-w-0 truncate rounded-md bg-subtle px-1.5 text-[11px] font-medium">
          {board}
        </span>
      ) : null}
      {task.checklist.length ? (
        <span className="shrink-0 font-mono">
          {checked}/{task.checklist.length}
        </span>
      ) : null}
    </span>
  );
};

/**
 * Ab `md` eine Zeile wie in den anderen Kacheln der Startseite (start/tile-row.tsx): Titel und Angaben
 * nebeneinander, die Fälligkeit überall an derselben Stelle.
 */
const ONE_LINE =
  "md:h-5 md:min-h-0 md:flex-row md:items-baseline md:justify-start md:gap-4 md:pl-1.5 md:*:flex-1 pointer-coarse:md:h-6 pointer-coarse:md:min-h-0";

export const TaskRow = ({
  task,
  today,
  active,
  board,
  note,
  assignee,
  onToggle,
  onDelete,
  inTasks = true,
  oneLine = false,
}: {
  task: Task;
  today: string;
  active: boolean;
  /** The shared mailbox's name, when the list mixes boards. */
  board: string | null;
  /** Was an dieser Stelle noch dazugehört, etwa „von Anna“. */
  note?: string;
  assignee: string | null;
  onToggle: () => void;
  /** Where the task may be deleted: a bin when the row is pointed at (the phone has it in the task). */
  onDelete?: () => void;
  /** Within the tasks app the view stays as it is; elsewhere (a contact) it opens the task. */
  inTasks?: boolean;
  oneLine?: boolean;
}) => {
  const done = task.status === "done";
  return (
    <TaskContextMenu task={task}>
      <div
        className={cn(
          // `z-[1]`: Der Fokusring des Links ragt über die Zeile hinaus, die nächste verdeckte ihn.
          "group relative flex rounded-[10px] hover:bg-hover has-[a:focus-visible]:z-[1]",
          active && "bg-subtle",
        )}
      >
        {/* Eine eigene Spalte wie in der Mailliste: Ein Klick neben das Kästchen hakt ab; der Rest
            der Zeile bis an ihren Rand öffnet die Aufgabe. */}
        <label className="group/tick tap-area flex shrink-0 px-3 pt-3">
          <Checkbox
            checked={done}
            onChange={onToggle}
            aria-label={m.tasks_toggle_done({ title: task.title })}
            className="size-[18px] rounded-full group-hover/tick:border-fg"
          />
        </label>
        <Link
          to="/tasks"
          search={inTasks ? (prev) => ({ ...prev, task: task.id }) : { task: task.id }}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-[10px] py-2.5 pr-3 text-fg no-underline"
        >
          <span
            className={cn(
              "flex pointer-coarse:min-h-11 min-w-0 flex-1 flex-col justify-center gap-1",
              oneLine && ONE_LINE,
            )}
          >
            <span className={cn("truncate font-medium", done && "text-muted line-through")}>
              {task.title}
            </span>
            <TaskFacts task={task} today={today} board={board} note={note} />
          </span>
          {assignee ? <ColleagueAvatar id={task.assigneeId} name={assignee} size={24} /> : null}
        </Link>
        {onDelete ? (
          <DeleteTaskButton
            label={m.tasks_delete_named({ title: task.title })}
            onDelete={onDelete}
            className="absolute top-2 right-2 hidden bg-bg opacity-0 group-hover:opacity-100 focus-visible:opacity-100 md:pointer-fine:flex"
          />
        ) : null}
      </div>
    </TaskContextMenu>
  );
};
