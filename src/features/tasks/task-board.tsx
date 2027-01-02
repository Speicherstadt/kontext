/**
 * One board – an account's own or a project: its columns (built-in or its own), cards in their
 * order. Cards are dragged between and within columns (the new place is set between its
 * neighbours); on a board by priority the order is given, and dragging only changes the column.
 * On a phone the columns scroll sideways and the status is changed in the task. A right-click on a
 * card opens its menu (task-menu.tsx), also to move it by keyboard.
 */

import { Link } from "@tanstack/react-router";
import { Mail, Plus, Repeat } from "lucide-react";
import { type DragEvent, type FormEvent, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { usePeople } from "@/directory/queries";
import { PersonAvatar, PresenceText } from "@/features/presence/person-avatar";
import { cn } from "@/lib/cn";
import { dateKey } from "@/lib/jscalendar";
import {
  type BoardSort,
  column,
  columnLabel,
  dropPatch,
  dueLabel,
  type NewTask,
  parseQuickAdd,
  type Task,
  type TaskStatus,
} from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { PriorityMark } from "./priority-mark";
import { type Board, useColumns, useSort, useTaskActions } from "./queries";
import { ShowDone } from "./task-list";
import { TaskContextMenu } from "./task-menu";
import { dueTone } from "./task-row";

const DOTS: Record<string, string> = {
  open: "bg-hue-gray",
  doing: "bg-hue-blue",
  waiting: "bg-hue-yellow",
  done: "bg-hue-green",
};
/** Columns a team added take these in turn. */
const OWN_DOTS = ["bg-hue-violet", "bg-hue-orange", "bg-hue-pink", "bg-hue-teal", "bg-hue-red"];

type Drop = { status: TaskStatus; index: number };

/** What a card shows: title, the mail it came from, due date, checklist and who does it. */
const CardBody = ({
  task,
  done,
  assignee,
  today,
}: {
  task: Task;
  done: boolean;
  assignee: string | undefined;
  today: string;
}) => {
  const mail = task.links.find((link) => link.kind === "mail");
  return (
    <>
      <span className={cn("leading-snug font-medium", done && "line-through")}>
        {task.title}
        {task.repeat ? (
          <Repeat size={12} className="ml-1.5 inline text-muted" aria-label={m.tasks_repeat()} />
        ) : null}
      </span>
      {mail ? (
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
          <Mail size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{mail.detail || mail.label}</span>
        </span>
      ) : null}
      {task.dueDate || assignee || task.checklist.length || (task.priority && !done) ? (
        <span className="flex items-center gap-2 text-[12px]">
          {done ? null : <PriorityMark priority={task.priority} />}
          {task.dueDate ? (
            <span
              className={cn("rounded-md bg-subtle px-1.5 py-0.5 font-medium", dueTone(task, today))}
            >
              {dueLabel(task.dueDate, task.dueTime, today)}
            </span>
          ) : null}
          {task.checklist.length ? (
            <span className="font-mono text-muted">
              {task.checklist.filter((item) => item.done).length}/{task.checklist.length}
            </span>
          ) : null}
          <span className="flex-1" />
          {assignee ? (
            <>
              <PersonAvatar id={task.assigneeId} name={assignee} size={22} />
              <span className="sr-only">
                {assignee}
                <PresenceText id={task.assigneeId} />
              </span>
            </>
          ) : null}
        </span>
      ) : null}
    </>
  );
};

/** Ziehen und Ablegen von Karten: Zustand, Zielmarkierung und Patch beim Loslassen. */
const useBoardDrag = (
  tasks: Task[],
  sort: BoardSort,
  onMove: (id: string, patch: { status: TaskStatus; position?: number }) => void,
) => {
  const [dragged, setDragged] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);

  /** Over a column; by priority its own column is no target, so it shows no mark there. */
  const over = (event: DragEvent, status: TaskStatus, count: number) => {
    const own = tasks.find((task) => task.id === dragged)?.status === status;
    if (sort === "priority" && own) {
      event.dataTransfer.dropEffect = "none";
      return setDrop(null);
    }
    if (drop?.status !== status) setDrop({ status, index: count });
  };

  /** Above or below a card's middle: before it, or after it. By priority: the column's end. */
  const overCard = (event: DragEvent, status: TaskStatus, index: number, count: number) => {
    event.preventDefault();
    event.stopPropagation();
    if (sort === "priority") return over(event, status, count);
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > box.top + box.height / 2;
    setDrop({ status, index: index + (after ? 1 : 0) });
  };

  const place = (status: TaskStatus, index: number) => {
    const task = tasks.find((candidate) => candidate.id === dragged);
    setDragged(null);
    setDrop(null);
    if (!task) return;
    const others = column(tasks, status, sort).filter((other) => other.id !== task.id);
    const patch = dropPatch(task, status, index, others, sort);
    if (patch) onMove(task.id, patch);
  };

  return {
    dragged,
    drop,
    start: (id: string) => setDragged(id),
    end: () => {
      setDragged(null);
      setDrop(null);
    },
    over,
    overCard,
    place,
  };
};

/**
 * „+ Aufgabe“ einer Spalte: welche Spalte gerade tippt, der Text und das Anlegen aus der
 * Schnelleingabe (Titel, Fälligkeit, Priorität) in dieser Spalte.
 */
const useColumnEntry = (board: Board, today: string, create: (task: NewTask) => void) => {
  const [adding, setAdding] = useState<TaskStatus | null>(null);
  const [entry, setEntry] = useState("");
  const add = (event: FormEvent, status: TaskStatus) => {
    event.preventDefault();
    if (!entry.trim()) return;
    const { title, dueDate, priority } = parseQuickAdd(entry, today);
    setEntry("");
    create({
      accountId: board.accountId,
      projectId: board.projectId,
      title,
      dueDate,
      priority,
      status,
    });
  };
  return { adding, setAdding, entry, setEntry, add };
};

export const TaskBoard = ({
  board,
  tasks,
  openId,
  hideDone = false,
}: {
  board: Board;
  tasks: Task[];
  openId: string | undefined;
  /** The cards of "Erledigt" stay away; the column takes drops all the same. */
  hideDone?: boolean;
}) => {
  const today = dateKey(new Date());
  const actions = useTaskActions();
  const toast = useToast();
  const people = usePeople();
  const columns = useColumns(board.id);
  const sort = useSort(board.id);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  const drag = useBoardDrag(tasks, sort, (id, patch) => void run(() => actions.update(id, patch)));

  const { adding, setAdding, entry, setEntry, add } = useColumnEntry(
    board,
    today,
    (task) => void run(() => actions.create(task)),
  );

  return (
    <div
      className="flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto bg-side px-4 py-4 md:grid md:snap-none md:px-6"
      style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(220px, 1fr))` }}
    >
      {columns.map((boardColumn, columnIndex) => {
        const status = boardColumn.id;
        const hidden = hideDone && status === "done";
        const cards = hidden
          ? []
          : column(tasks, status, sort).filter(
              (task) => task.id !== drag.dragged || drag.drop === null,
            );
        const label = columnLabel(boardColumn);
        const own = columns.slice(0, columnIndex).filter((c) => !(c.id in DOTS)).length;
        const dot = DOTS[status] ?? OWN_DOTS[own % OWN_DOTS.length]!;
        return (
          <section
            key={status}
            aria-label={label}
            onDragOver={(event) => {
              event.preventDefault();
              drag.over(event, status, cards.length);
            }}
            onDrop={(event) => {
              event.preventDefault();
              drag.place(status, drag.drop?.status === status ? drag.drop.index : cards.length);
            }}
            className="flex w-[82vw] shrink-0 snap-start flex-col gap-2 self-start rounded-[14px] bg-subtle p-2.5 md:w-auto"
          >
            <h2 className="m-0 flex items-center gap-2 px-1 pt-0.5 pb-1 text-[13px] font-medium">
              <span aria-hidden="true" className={cn("size-2 rounded-full", dot)} />
              {label}
              <span className="font-mono text-[12px] font-normal text-muted">
                {column(tasks, status).length}
              </span>
            </h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {cards.map((task, index) => {
                const assignee = people.find((person) => person.id === task.assigneeId)?.name;
                return (
                  <li key={task.id} className="flex flex-col gap-2">
                    {drag.drop?.status === status && drag.drop.index === index ? (
                      <DropMark />
                    ) : null}
                    <TaskContextMenu task={task}>
                      <Link
                        to="/tasks"
                        from="/tasks"
                        search={(prev) => ({ ...prev, task: task.id })}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/plain", task.id);
                          event.dataTransfer.effectAllowed = "move";
                          drag.start(task.id);
                        }}
                        onDragEnd={drag.end}
                        onDragOver={(event) => drag.overCard(event, status, index, cards.length)}
                        className={cn(
                          "flex flex-col gap-2 rounded-[10px] border border-border bg-bg p-3 text-fg no-underline shadow-sm hover:border-muted",
                          task.id === openId && "ring-2 ring-accent",
                          task.id === drag.dragged && "opacity-40",
                          status === "done" && "opacity-70",
                        )}
                      >
                        <CardBody
                          task={task}
                          done={status === "done"}
                          assignee={assignee}
                          today={today}
                        />
                      </Link>
                    </TaskContextMenu>
                  </li>
                );
              })}
            </ul>
            {drag.drop?.status === status && drag.drop.index >= cards.length ? <DropMark /> : null}
            {hidden && column(tasks, status).length > 0 ? (
              <ShowDone count={column(tasks, status).length} />
            ) : null}
            {adding === status ? (
              <form onSubmit={(event) => add(event, status)}>
                <input
                  autoFocus
                  aria-label={m.tasks_add_to_column({ column: label })}
                  placeholder={m.tasks_title_field()}
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                  onBlur={() => !entry.trim() && setAdding(null)}
                  className="h-9 pointer-coarse:h-11 w-full rounded-lg border border-border bg-bg px-3 text-[14px] focus:border-muted"
                />
              </form>
            ) : (
              <button
                type="button"
                aria-label={m.tasks_add_to_column({ column: label })}
                onClick={() => setAdding(status)}
                // As tall as the field it opens and with its text in the same place: the column
                // does not grow or shift when one clicks it.
                className="tap-area flex h-9 pointer-coarse:h-11 w-full items-center gap-1.5 rounded-lg border border-transparent px-3 text-[14px] text-muted hover:bg-hover hover:text-fg"
              >
                <Plus size={14} /> {m.tasks_from_mail()}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
};

const DropMark = () => (
  <div
    aria-hidden="true"
    className="h-14 rounded-[10px] border-[1.5px] border-dashed border-accent bg-accent/5"
  />
);
