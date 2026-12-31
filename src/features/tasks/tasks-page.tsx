/**
 * The tasks app: views and boards | the list (or a board) | the open task. On a phone one screen
 * at a time, chosen by the URL; views and boards are chips above the list. A board is a mailbox's
 * own or one of its projects.
 */

import { Link, useNavigate } from "@tanstack/react-router";
import { Columns3, EyeOff, List, Pencil, Plus, SquareKanban } from "lucide-react";
import { useState } from "react";
import { SearchField } from "@/components/search-field";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
import { useSearchWords } from "@/components/use-search-words";
import { useMe, usePeople } from "@/directory/queries";
import type { TasksSearch } from "@/features/tasks/search-params";
import { cn } from "@/lib/cn";
import { dateKey } from "@/lib/jscalendar";
import { boardKey, inView, type TaskView, taskMatches } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { BoardDialog } from "./board-dialog";
import { ColumnsDialog } from "./columns-dialog";
import { setHideDone, useHideDone } from "./hide-done";
import { useBoards, useTasks } from "./queries";
import { TaskBoard } from "./task-board";
import { TaskDetail } from "./task-detail";
import { TaskDialog } from "./task-dialog";
import { TaskList } from "./task-list";
import { TaskSidebar, VIEWS } from "./task-sidebar";

const chip = (active: boolean) =>
  cn(
    "tap-area flex h-8 shrink-0 items-center rounded-full px-3.5 text-[14px] no-underline",
    active ? "bg-primary text-onprimary" : "border border-border text-muted",
  );

/** Am Handy über der Liste, was die Seitenleiste sonst zeigt. */
const PhoneChips = ({
  view,
  board,
  boards,
  onNewBoard,
}: {
  view: TaskView;
  /** Die Id des offenen Boards. */
  board: string | undefined;
  boards: { id: string; name: string }[];
  onNewBoard: () => void;
}) => (
  <nav
    aria-label={m.tasks_title()}
    className="-mx-4 flex gap-1.5 overflow-x-auto px-4 md:hidden pointer-coarse:-my-1.5 pointer-coarse:py-1.5"
  >
    {VIEWS.map(({ view: key, label }) => {
      const active = !board && view === key;
      return (
        <Link
          key={key}
          to="/tasks"
          search={{ show: key }}
          aria-current={active ? "page" : undefined}
          className={chip(active)}
        >
          {label()}
        </Link>
      );
    })}
    {boards.map(({ id, name }) => (
      <Link
        key={id}
        to="/tasks"
        search={{ board: id }}
        aria-current={board === id ? "page" : undefined}
        className={chip(board === id)}
      >
        {name}
      </Link>
    ))}
    <button
      type="button"
      onClick={onNewBoard}
      aria-label={m.tasks_board_new()}
      className={cn(chip(false), "px-2.5")}
    >
      <Plus size={16} />
    </button>
  </nav>
);

const ModeSwitch = ({ board, mode }: { board: string; mode: "list" | "board" }) => (
  <div className="flex gap-0.5 rounded-[10px] bg-subtle p-1">
    {(
      [
        ["list", m.tasks_list(), List],
        ["board", m.tasks_board(), SquareKanban],
      ] as const
    ).map(([value, label, Icon]) => (
      <Link
        key={value}
        to="/tasks"
        search={{ board, mode: value }}
        aria-current={mode === value ? "page" : undefined}
        aria-label={label}
        className={cn(
          "tap-area flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] no-underline",
          mode === value ? "bg-bg text-fg shadow-sm" : "text-muted hover:text-fg",
        )}
      >
        <Icon size={14} />
        <span className="hidden sm:inline">{label}</span>
      </Link>
    ))}
  </div>
);

/** Named in full where there is room (the board), else the icon with its name as a tip. */
const HideDoneToggle = ({ hidden, labelled }: { hidden: boolean; labelled: boolean }) => (
  <Button
    variant="ghost"
    size={labelled ? "sm" : "iconSm"}
    aria-pressed={hidden}
    aria-label={m.tasks_hide_done()}
    title={m.tasks_hide_done()}
    onClick={() => setHideDone(!hidden)}
    className={cn(hidden && "bg-subtle text-fg")}
  >
    <EyeOff size={16} />
    {labelled ? <span className="hidden sm:inline">{m.tasks_hide_done()}</span> : null}
  </Button>
);

export const TasksPage = ({ search }: { search: TasksSearch }) => {
  const navigate = useNavigate();
  const me = useMe();
  const { tasks } = useTasks();
  const allBoards = useBoards();
  const today = dateKey(new Date());
  const [creating, setCreating] = useState(false);
  const [editingColumns, setEditingColumns] = useState(false);
  const hideDone = useHideDone();
  /** The board dialog: a new board, or the open project to rename or delete. */
  const [boardDialog, setBoardDialog] = useState<"new" | "edit" | null>(null);
  const [words, setWords] = useSearchWords(search.q);
  const people = usePeople();

  const board = search.board
    ? allBoards.find((candidate) => candidate.id === search.board)
    : undefined;
  const mode = board ? (search.mode ?? "board") : "list";
  const view: TaskView = search.show ?? "mine";
  const open = tasks.find((task) => task.id === search.task);
  // A search looks through every task one sees, not just the view or board.
  const nameOf = (id: string | null) => people.find((person) => person.id === id)?.name ?? null;
  const found = words.trim()
    ? tasks.filter((task) => taskMatches(task, words.trim(), nameOf(task.assigneeId)))
    : null;
  const inList = board
    ? tasks.filter((task) => boardKey(task) === board.id)
    : tasks.filter((task) => inView(task, view, me, today));
  // The view "Erledigt" is nothing else; there the switch is not offered.
  const canHide = board !== undefined || view !== "done";
  const shown =
    canHide && hideDone && mode === "list"
      ? inList.filter((task) => task.status !== "done")
      : inList;
  const title = board
    ? board.projectId || board.isPersonal
      ? board.name
      : m.tasks_board_of({ mailbox: board.name })
    : VIEWS.find((entry) => entry.view === view)!.label();
  const counts = Object.fromEntries(
    VIEWS.map(({ view: key }) => [
      key,
      tasks.filter((task) => inView(task, key, me, today)).length,
    ]),
  ) as Record<TaskView, number>;
  const boards = allBoards.map((entry) => ({
    ...entry,
    open: tasks.filter((task) => boardKey(task) === entry.id && task.status !== "done").length,
  }));
  // A quick entry in "Heute" is due today, otherwise it would not show where it was typed.
  const addTo = board
    ? { accountId: board.accountId, projectId: board.projectId, assigneeId: null }
    : view === "done"
      ? null
      : { accountId: me, assigneeId: null, ...(view === "today" ? { dueDate: today } : {}) };

  const phoneChips = (
    <PhoneChips
      view={view}
      board={board?.id}
      boards={boards}
      onNewBoard={() => setBoardDialog("new")}
    />
  );

  const closeTask = () =>
    void navigate({
      from: "/tasks",
      to: "/tasks",
      search: (prev) => ({ ...prev, task: undefined }),
    });

  return (
    <>
      <div className="hidden h-full w-sidebar shrink-0 flex-col border-r border-border bg-side lg:flex">
        <TaskSidebar
          search={search}
          counts={counts}
          boards={boards}
          onNew={() => setCreating(true)}
          onNewBoard={() => setBoardDialog("new")}
        />
      </div>
      {mode === "board" && board ? (
        <>
          <section
            aria-label={title}
            className={cn("h-full min-w-0 flex-1 flex-col", open ? "hidden xl:flex" : "flex")}
          >
            <header className="enter-screen flex flex-col gap-3 border-b border-border px-4 pt-3 pb-3 md:px-6 md:pt-4">
              <div className="flex items-center gap-3">
                <h1 className="m-0 flex-1 truncate text-[30px] leading-tight font-semibold md:text-[18px]">
                  {title}
                </h1>
                {board.projectId ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setBoardDialog("edit")}
                    aria-label={m.tasks_board_edit()}
                    title={m.tasks_board_edit()}
                  >
                    <Pencil size={16} />
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingColumns(true)}
                  aria-label={m.tasks_columns_edit()}
                >
                  <Columns3 size={16} />
                  <span className="hidden sm:inline">{m.tasks_columns_edit()}</span>
                </Button>
                <HideDoneToggle hidden={hideDone} labelled />
                <ModeSwitch board={board.id} mode="board" />
              </div>
              {phoneChips}
            </header>
            <TaskBoard board={board} tasks={shown} openId={open?.id} hideDone={hideDone} />
            <TabBar />
          </section>
          {open ? (
            <aside className="flex h-full w-full flex-col border-l border-border xl:w-[460px] xl:shrink-0">
              <TaskDetail key={open.id} task={open} onClose={closeTask} />
            </aside>
          ) : null}
        </>
      ) : (
        <>
          <div
            className={cn(
              "h-full w-full shrink-0 flex-col border-border md:w-[380px] md:border-r xl:w-[460px]",
              open ? "hidden md:flex" : "flex",
            )}
          >
            <div className="enter-screen min-h-0 flex-1">
              <TaskList
                title={found ? m.tasks_search_hits() : title}
                tasks={found ?? shown}
                openId={open?.id}
                addTo={found ? null : addTo}
                showBoards={!board || found !== null}
                hiddenDone={found ? 0 : inList.length - shown.length}
                empty={found ? m.mail_empty_search() : undefined}
                header={
                  <>
                    {canHide && !found ? (
                      <HideDoneToggle hidden={hideDone} labelled={false} />
                    ) : null}
                    {board ? <ModeSwitch board={board.id} mode="list" /> : null}
                  </>
                }
                below={
                  <>
                    <SearchField label={m.tasks_search()} value={words} onChange={setWords} />
                    {found ? null : phoneChips}
                  </>
                }
              />
            </div>
            <TabBar />
          </div>
          <main className={cn("h-full min-w-0 flex-1 flex-col", open ? "flex" : "hidden md:flex")}>
            {open ? (
              <TaskDetail key={open.id} task={open} />
            ) : (
              <div className="flex flex-1 items-center justify-center text-[14px] text-muted">
                {m.tasks_pick()}
              </div>
            )}
          </main>
        </>
      )}
      {editingColumns && board ? (
        <ColumnsDialog boardId={board.id} title={title} onClose={() => setEditingColumns(false)} />
      ) : null}
      {creating ? (
        <TaskDialog
          starts={[
            { title: "", accountId: board?.accountId ?? me, projectId: board?.projectId ?? null },
          ]}
          onClose={() => setCreating(false)}
        />
      ) : null}
      {boardDialog ? (
        <BoardDialog
          board={boardDialog === "edit" ? board : undefined}
          accountId={board?.accountId}
          onClose={() => setBoardDialog(null)}
          onDone={(key) => void navigate({ to: "/tasks", search: { board: key } })}
        />
      ) : null}
    </>
  );
};
