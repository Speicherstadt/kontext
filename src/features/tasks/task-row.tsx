/**
 * One task in a list: its box to tick off, title, due date, what it is about, who does it; a
 * right-click opens its menu (task-menu.tsx).
 */
import { Link } from "@tanstack/react-router";
import { BellRing, Mail, Repeat } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { PersonAvatar, PresenceText } from "@/features/presence/person-avatar";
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
}) => {
  const done = task.status === "done";
  return (
    <TaskContextMenu task={task}>
      <div
        className={cn(
          "group relative flex items-start gap-3 rounded-[10px] px-3 py-2.5 hover:bg-hover",
          active && "bg-subtle",
        )}
      >
        {/* More to hit than the box shows: a click just beside it ticks off, not opens. */}
        <label className="tap-area -m-2.5 mt-[-8px] flex shrink-0 p-2.5">
          <Checkbox
            checked={done}
            onChange={onToggle}
            aria-label={m.tasks_toggle_done({ title: task.title })}
            className="size-[18px] rounded-full"
          />
        </label>
        <Link
          to="/tasks"
          search={inTasks ? (prev) => ({ ...prev, task: task.id }) : { task: task.id }}
          className="flex pointer-coarse:min-h-11 min-w-0 flex-1 flex-col justify-center gap-1 text-fg no-underline"
        >
          <span className={cn("truncate font-medium", done && "text-muted line-through")}>
            {task.title}
          </span>
          <TaskFacts task={task} today={today} board={board} note={note} />
        </Link>
        {assignee ? (
          <>
            <PersonAvatar id={task.assigneeId} name={assignee} size={24} />
            <span className="sr-only">
              {assignee}
              <PresenceText id={task.assigneeId} />
            </span>
          </>
        ) : null}
        {onDelete ? (
          <DeleteTaskButton
            label={m.tasks_delete_named({ title: task.title })}
            onDelete={onDelete}
            className="absolute top-2 right-2 hidden bg-bg md:flex md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          />
        ) : null}
      </div>
    </TaskContextMenu>
  );
};
