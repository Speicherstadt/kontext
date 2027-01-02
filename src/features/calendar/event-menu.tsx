/**
 * Das Rechtsklick-Menü eines Termins in den Ansichten (ui/context-menu.tsx): was sein Fenster
 * anbietet, mit denselben Bedingungen (event-actions.ts). Bearbeiten und Duplizieren öffnen das
 * Fenster gleich im Editor (`editor` in der Adresse); der Dialog der Aufgabe lebt neben dem Menü,
 * das nach der Auswahl abgebaut ist.
 */
import { Link } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  Copy,
  Eye,
  ListChecks,
  Pencil,
  Trash2,
} from "lucide-react";
import { type ReactElement, useState } from "react";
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
import { type CalendarEvent, eventTitle, isInstance } from "@/lib/jscalendar";
import { m } from "@/paraglide/messages";
import { TaskDialog, type TaskStart } from "../tasks/task-dialog";
import { type Answer, useEventActions } from "./event-actions";
import { eventSearch, useSeries } from "./queries";

type Actions = ReturnType<typeof useEventActions>;

const ANSWERS = [
  ["accepted", m.calendar_accept, CircleCheck],
  ["tentative", m.calendar_tentative, CircleHelp],
  ["declined", m.calendar_decline, CircleX],
] as const;

/** Zusagen, Vielleicht, Absagen; die gegebene Antwort hat ein Häkchen. */
const AnswerItems = ({ actions }: { actions: Actions }) =>
  actions.invited ? (
    <>
      <MenuSeparator />
      <MenuRadioGroup
        aria-label={m.calendar_answer()}
        value={actions.invited[1].participationStatus ?? "needs-action"}
        onValueChange={(status) => void actions.answer(status as Answer)}
      >
        {ANSWERS.map(([status, label, Icon]) => (
          <MenuRadioItem key={status} value={status}>
            <Icon size={16} /> {label()}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </>
  ) : null;

/** Was „Löschen“ an einem Termin einer Serie anbietet, hier und im Fenster (event-details.tsx). */
export const SeriesDeleteItems = ({ actions }: { actions: Actions }) => (
  <>
    <MenuItem onSelect={() => void actions.removeOne()}>{m.calendar_delete_this()}</MenuItem>
    {actions.removeFollowing ? (
      <MenuItem onSelect={() => void actions.removeFollowing?.()}>
        {m.calendar_delete_following()}
      </MenuItem>
    ) : null}
    <MenuItem onSelect={() => void actions.removeSeries()} className="text-danger">
      {m.calendar_delete_series()}
    </MenuItem>
  </>
);

/** Ein Termin wird gelöscht, einer aus einer Serie wahlweise allein, ab hier oder mit ihr. */
const DeleteItems = ({ actions }: { actions: Actions }) =>
  actions.deletion === "single" ? (
    <MenuItem onSelect={() => void actions.removeOne()} className="text-danger">
      <Trash2 size={16} /> {m.calendar_event_delete()}
    </MenuItem>
  ) : actions.deletion === "series" ? (
    <MenuSub>
      <MenuSubTrigger className="text-danger">
        <Trash2 size={16} /> {m.calendar_delete_menu()}
      </MenuSubTrigger>
      <MenuSubContent aria-label={m.calendar_delete_menu()}>
        <SeriesDeleteItems actions={actions} />
      </MenuSubContent>
    </MenuSub>
  ) : null;

const EventItems = ({
  event,
  onTask,
}: {
  event: CalendarEvent;
  onTask: (start: TaskStart) => void;
}) => {
  // Die Serie nur für „Diesen und alle folgenden“; bis sie da ist, fehlt der Eintrag.
  const { data: series } = useSeries(isInstance(event) ? event : undefined);
  const actions = useEventActions(event, series ?? undefined);
  const search = eventSearch(event);
  return (
    <>
      <MenuItem asChild>
        <Link to="/calendar" search={(prev) => ({ ...prev, ...search })}>
          <Eye size={16} /> {m.calendar_event_open()}
        </Link>
      </MenuItem>
      {actions.editable ? (
        <MenuItem asChild>
          <Link to="/calendar" search={(prev) => ({ ...prev, ...search, editor: "edit" as const })}>
            <Pencil size={16} /> {m.contacts_edit()}
          </Link>
        </MenuItem>
      ) : null}
      {actions.mayDuplicate ? (
        <MenuItem asChild>
          <Link to="/calendar" search={(prev) => ({ ...prev, ...search, editor: "copy" as const })}>
            <Copy size={16} /> {m.calendar_duplicate()}
          </Link>
        </MenuItem>
      ) : null}
      <AnswerItems actions={actions} />
      {actions.taskStart ? (
        <>
          <MenuSeparator />
          <MenuItem onSelect={() => onTask(actions.taskStart!)}>
            <ListChecks size={16} /> {m.calendar_task_for_event()}
          </MenuItem>
        </>
      ) : null}
      {/* Löschen für sich, damit kein Griff daneben es trifft: es fragt nicht nach. */}
      {actions.deletion ? <MenuSeparator /> : null}
      <DeleteItems actions={actions} />
    </>
  );
};

/** Legt das Menü um den Link eines Termins (`children`). */
export const EventMenu = ({
  event,
  children,
}: {
  event: CalendarEvent;
  children: ReactElement;
}) => {
  const [task, setTask] = useState<TaskStart | null>(null);
  return (
    <>
      <ContextMenu
        label={eventTitle(event, m.calendar_event_private())}
        menu={<EventItems event={event} onTask={setTask} />}
      >
        {children}
      </ContextMenu>
      {task ? <TaskDialog starts={[task]} onClose={() => setTask(null)} /> : null}
    </>
  );
};
