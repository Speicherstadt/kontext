/** „Aufgaben“: überfällige, heutige, neu zugewiesene und die nächsten, zum Abhaken. */
import { useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { usePeople } from "@/directory/queries";
import { firstName } from "@/lib/chat";
import { TILE_ROWS } from "@/lib/start-tiles";
import { boardKey, type Task } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { useBoards, useTaskActions } from "../tasks/queries";
import { TaskRow } from "../tasks/task-row";
import { Tile, type TileState } from "./tile";

/**
 * Ab `md` stehen Titel und Angaben der Zeile aus „Aufgaben“ nebeneinander, die Fälligkeit in jeder
 * an derselben Stelle. Von außen, denn dort bleibt sie zweizeilig.
 */
const ONE_LINE =
  "md:[&_a]:h-5 md:[&_a]:min-h-0 md:[&_a]:flex-row md:[&_a]:items-baseline md:[&_a]:justify-start md:[&_a]:gap-4 md:[&_a]:pl-1.5 md:[&_a>span]:flex-1 pointer-coarse:md:[&_a]:h-6";

/** Hakt ab, mit „Rückgängig“. */
const useTickOff = () => {
  const actions = useTaskActions();
  const toast = useToast();
  return async (task: Task) => {
    try {
      await actions.update(task.id, { status: "done" });
      toast.show(m.calendar_task_done({ title: task.title }), "info", {
        undo: () => actions.update(task.id, { status: task.status }),
      });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
};

export const TaskTile = ({
  tasks,
  today,
  me,
  state,
}: {
  tasks: Task[];
  today: string;
  me: string;
  state: TileState;
}) => {
  const people = usePeople();
  const boards = useBoards();
  const tickOff = useTickOff();
  const frame = useRef<HTMLDivElement>(null);
  const boardOf = (task: Task) => {
    const board = boards.find(({ id }) => id === boardKey(task));
    return board && !(board.isPersonal && board.projectId === null) ? board.name : null;
  };
  const noteOf = ({ assignedBy, assigneeId }: Task) => {
    const giver = people.find(({ id }) => id === assignedBy);
    return giver && giver.id !== me && assigneeId === me
      ? m.start_task_new({ name: firstName(giver.name) })
      : undefined;
  };
  const onToggle = (task: Task) => {
    // Die Zeile geht mit dem Haken; der Fokus bleibt in der Kachel, statt auf die Seite zu fallen.
    frame.current?.querySelector<HTMLElement>("h2 a")?.focus({ preventScroll: true });
    void tickOff(task);
  };
  return (
    <div ref={frame}>
      <Tile
        id="tasks"
        title={m.nav_tasks()}
        count={tasks.length}
        all={{ to: "/tasks" }}
        state={state}
        empty={m.start_tasks_empty()}
      >
        {tasks.slice(0, TILE_ROWS).map((task) => (
          <li key={task.id} className={ONE_LINE}>
            <TaskRow
              task={task}
              today={today}
              active={false}
              board={boardOf(task)}
              note={noteOf(task)}
              assignee={null}
              inTasks={false}
              onToggle={() => onToggle(task)}
            />
          </li>
        ))}
      </Tile>
    </div>
  );
};
