/**
 * Das Rechtsklick-Menü einer Aufgabe (ui/context-menu.tsx), überall, wo sie als Zeile oder Karte
 * steht: in Liste und Board, beim Kontakt und im Kalender. Es bietet, was ihr Fenster
 * (task-detail.tsx) auch kann: abhaken oder wieder öffnen, Status, Priorität, Fälligkeit und
 * Löschen. Eine Auswahl gibt es bei Aufgaben nicht; das Menü wirkt immer auf die eine.
 */
import { CalendarClock, Check, Columns3, Flag, RotateCcw, Trash2 } from "lucide-react";
import type { ReactElement } from "react";
import { ContextMenu } from "@/components/ui/context-menu";
import {
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { dateKey } from "@/lib/jscalendar";
import { duePatch } from "@/lib/task-reminders";
import {
  boardKey,
  columnLabel,
  PRIORITY_LABELS,
  quickDays,
  TASK_PRIORITIES,
  type Task,
  type TaskPriority,
} from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import type { TaskPatch } from "../../../server/model/tasks";
import { useDeleteTask } from "./delete-task";
import { useColumns, useOnMyBoards, useTaskActions } from "./queries";

/** Ändern mit Meldung bei einem Fehler, wie im Fenster der Aufgabe. */
const useSave = (task: Task) => {
  const actions = useTaskActions();
  const toast = useToast();
  return async (patch: TaskPatch) => {
    try {
      await actions.update(task.id, patch);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
};

/** Die Spalten ihres Boards, die gewählte mit Haken. */
const StatusSub = ({ task, save }: { task: Task; save: (patch: TaskPatch) => void }) => {
  const columns = useColumns(boardKey(task));
  return (
    <MenuSub>
      <MenuSubTrigger>
        <Columns3 size={16} /> {m.tasks_status()}
      </MenuSubTrigger>
      <MenuSubContent aria-label={m.tasks_status()}>
        <MenuRadioGroup value={task.status} onValueChange={(status) => save({ status })}>
          {columns.map((column) => (
            <MenuRadioItem key={column.id} value={column.id}>
              {columnLabel(column)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubContent>
    </MenuSub>
  );
};

/** Wie das Feld „Priorität“: zuerst ohne, dann von hoch nach niedrig. */
const PrioritySub = ({ task, save }: { task: Task; save: (patch: TaskPatch) => void }) => (
  <MenuSub>
    <MenuSubTrigger>
      <Flag size={16} /> {m.tasks_priority()}
    </MenuSubTrigger>
    <MenuSubContent aria-label={m.tasks_priority()}>
      <MenuRadioGroup
        value={task.priority ?? ""}
        onValueChange={(priority) => save({ priority: (priority || null) as TaskPriority | null })}
      >
        <MenuRadioItem value="">{m.tasks_priority_none()}</MenuRadioItem>
        {TASK_PRIORITIES.map((priority) => (
          <MenuRadioItem key={priority} value={priority}>
            {PRIORITY_LABELS[priority]()}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </MenuSubContent>
  </MenuSub>
);

/**
 * Die Tage des Dialogs „Neue Aufgabe“; die Uhrzeit bleibt, die Erinnerung rückt mit wie im
 * Fenster. Ohne Datum geht auch die Uhrzeit.
 */
const DueSub = ({ task, save }: { task: Task; save: (patch: TaskPatch) => void }) => {
  const due = (day: string | null) =>
    save(duePatch(task, day, day ? task.dueTime : null, new Date()));
  return (
    <MenuSub>
      <MenuSubTrigger>
        <CalendarClock size={16} /> {m.tasks_due()}
      </MenuSubTrigger>
      <MenuSubContent aria-label={m.tasks_due()}>
        {quickDays(dateKey(new Date())).map(({ label, day }) => (
          <MenuItem key={label} onSelect={() => due(day)}>
            {label}
          </MenuItem>
        ))}
        {task.dueDate ? (
          <>
            <MenuSeparator />
            <MenuItem onSelect={() => due(null)}>{m.tasks_group_none()}</MenuItem>
          </>
        ) : null}
      </MenuSubContent>
    </MenuSub>
  );
};

/** Die Einträge; nur bei offenem Menü gerendert. */
const TaskItems = ({ task }: { task: Task }) => {
  const save = useSave(task);
  const deleteTask = useDeleteTask();
  const mayDelete = useOnMyBoards()(task);
  const done = task.status === "done";
  const change = (patch: TaskPatch) => void save(patch);
  return (
    <>
      <MenuItem onSelect={() => change({ status: done ? "open" : "done" })}>
        {done ? <RotateCcw size={16} /> : <Check size={16} />}
        {done ? m.tasks_reopen() : m.tasks_complete()}
      </MenuItem>
      <MenuSeparator />
      <StatusSub task={task} save={change} />
      <PrioritySub task={task} save={change} />
      <DueSub task={task} save={change} />
      {mayDelete ? (
        <>
          <MenuSeparator />
          <MenuItem
            onSelect={() => {
              // Statt der zweiten Frage am Mülleimer: das Menü ist nach dem Klick zu.
              if (window.confirm(m.tasks_delete_confirm({ title: task.title })))
                void deleteTask(task.id);
            }}
            className="text-danger"
          >
            <Trash2 size={16} /> {m.tasks_menu_delete()}
          </MenuItem>
        </>
      ) : null}
    </>
  );
};

/** Legt das Menü um die Zeile oder Karte einer Aufgabe; heißt wie die Aufgabe. */
export const TaskContextMenu = ({ task, children }: { task: Task; children: ReactElement }) => (
  <ContextMenu label={task.title} menu={<TaskItems task={task} />}>
    {children}
  </ContextMenu>
);
