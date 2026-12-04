/**
 * One task to read and change: title, status, who, when, which board, steps, notes and what it is
 * about (mails, contacts). Every change is saved at once; text when leaving the field.
 */

import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronLeft, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TimeInput } from "@/components/ui/time-input";
import { useToast } from "@/components/ui/toast";
import { useMe, usePeople } from "@/directory/queries";
import { LinkDocument } from "@/features/documents/document-actions";
import { useDocumentsConnected } from "@/features/documents/queries";
import { useShareWith } from "@/features/documents/use-share-with";
import { ItemLink, LinkIcon } from "@/features/links/item-link";
import { cn } from "@/lib/cn";
import { documentLink } from "@/lib/document-links";
import { LOCALE } from "@/lib/locale";
import { shiftedReminder } from "@/lib/task-reminders";
import {
  boardKey,
  columnLabel,
  dueLabel,
  REPEAT_LABELS,
  REPEATS,
  type Repeat,
  type Task,
  type TaskPriority,
} from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import type { TaskPatch } from "../../../server/model/tasks";
import { companyDay, nextDue } from "../../../server/model/tasks";
import { DeleteTaskButton, useDeleteTask } from "./delete-task";
import { priorityOptions } from "./priority-mark";
import { useBoards, useColumns, useOnMyBoards, useTaskActions } from "./queries";
import { TaskChecklist } from "./task-checklist";
import { TaskReminder } from "./task-reminder";

const createdFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "Europe/Berlin",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export const TaskDetail = ({ task, onClose }: { task: Task; onClose?: () => void }) => {
  const actions = useTaskActions();
  const deleteTask = useDeleteTask();
  const documentsConnected = useDocumentsConnected();
  const shareWith = useShareWith();
  const toast = useToast();
  const navigate = useNavigate();
  const people = usePeople();
  const boards = useBoards();
  const me = useMe();
  const columns = useColumns(boardKey(task));
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const done = task.status === "done";

  /** A new due day or time; the reminder moves along, the same distance before. */
  const saveDue = (dueDate: string | null, dueTime: string | null) => {
    const remindAt = shiftedReminder(task, { dueDate, dueTime }, new Date());
    void save({ dueDate, dueTime, ...(remindAt === undefined ? {} : { remindAt }) });
  };

  const save = async (patch: TaskPatch) => {
    try {
      await actions.update(task.id, patch);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  const close = () =>
    onClose
      ? onClose()
      : void navigate({
          from: "/tasks",
          to: "/tasks",
          search: (prev) => ({ ...prev, task: undefined }),
        });

  const remove = async () => {
    if (await deleteTask(task.id)) close();
  };

  const creator = people.find((person) => person.id === task.createdBy)?.name ?? "";
  const onMyBoards = useOnMyBoards()(task);
  const moveTo = (key: string) => {
    const board = boards.find((candidate) => candidate.id === key);
    if (board) void save({ accountId: board.accountId, projectId: board.projectId });
  };
  const owner = people.find((person) => person.id === task.accountId)?.name ?? "";

  return (
    <article aria-label={task.title} className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-2 md:px-3">
        <button
          type="button"
          onClick={close}
          aria-label={m.mail_back()}
          className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-hover md:hidden"
        >
          <ChevronLeft size={20} />
        </button>
        <Button
          size="sm"
          variant={done ? "outline" : "primary"}
          onClick={() => void save({ status: done ? "open" : "done" })}
        >
          {done ? <RotateCcw size={14} /> : <Check size={14} />}
          {done ? m.tasks_reopen() : m.tasks_complete()}
        </Button>
        <div className="flex-1" />
        {onMyBoards ? (
          <DeleteTaskButton label={m.tasks_delete()} onDelete={() => void remove()} />
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex max-w-[720px] flex-col gap-5 px-5 py-5 md:px-8">
          <textarea
            aria-label={m.tasks_title_field()}
            value={title}
            rows={1}
            onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
            onBlur={() =>
              title.trim() && title.trim() !== task.title && void save({ title: title.trim() })
            }
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.currentTarget.blur();
            }}
            className={cn(
              "field-sizing-content w-full resize-none border-0 bg-transparent p-0 text-[22px] leading-snug font-semibold text-fg outline-none",
              done && "text-muted line-through",
            )}
          />
          <fieldset className="m-0 flex flex-wrap gap-0.5 self-start rounded-[10px] border-0 bg-subtle p-1">
            <legend className="sr-only">Status</legend>
            {columns.map((column) => (
              <button
                key={column.id}
                type="button"
                aria-pressed={task.status === column.id}
                onClick={() => void save({ status: column.id })}
                className={cn(
                  "h-7 rounded-md px-3 text-[13px]",
                  task.status === column.id
                    ? "bg-bg font-medium text-fg shadow-sm"
                    : "text-muted hover:text-fg",
                )}
              >
                {columnLabel(column)}
              </button>
            ))}
          </fieldset>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Label>
              {m.tasks_assignee()}
              <Select
                value={task.assigneeId ?? ""}
                onValueChange={(value) => {
                  const assigneeId = value || null;
                  void save({ assigneeId });
                  // Whoever takes it over can open its documents too.
                  for (const link of task.links)
                    if (link.kind === "document")
                      shareWith.task(assigneeId, link.ref, task.accountId);
                }}
                options={[
                  { value: "", label: m.tasks_nobody() },
                  ...people.map((person) => ({
                    value: person.id,
                    label: person.id === me ? m.tasks_me({ name: person.name }) : person.name,
                    hint: person.email || undefined,
                  })),
                ]}
                showHint
              />
            </Label>
            <Label>
              {m.tasks_board()}
              <Select
                value={boardKey(task)}
                disabled={!onMyBoards}
                onValueChange={moveTo}
                options={[
                  ...(onMyBoards
                    ? []
                    : [
                        {
                          value: boardKey(task),
                          label: m.tasks_board_of({ mailbox: owner || "—" }),
                        },
                      ]),
                  ...boards.map((board) => ({ value: board.id, label: board.label })),
                ]}
              />
            </Label>
            <Label>
              {m.tasks_due()}
              <DateInput
                value={task.dueDate ?? ""}
                onChange={(day) => saveDue(day || null, day ? task.dueTime : null)}
              />
            </Label>
            <Label>
              {m.tasks_time()}
              <TimeInput
                value={task.dueTime ?? ""}
                disabled={!task.dueDate}
                onChange={(time) => saveDue(task.dueDate, time || null)}
              />
            </Label>
            <Label>
              {m.tasks_priority()}
              <Select
                value={task.priority ?? ""}
                onValueChange={(priority) =>
                  void save({ priority: (priority || null) as TaskPriority | null })
                }
                options={priorityOptions()}
              />
            </Label>
          </div>
          {done ? null : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Label>
                {m.tasks_repeat()}
                <Select
                  value={task.repeat ?? ""}
                  onValueChange={(repeat) =>
                    void save({ repeat: (repeat || null) as Repeat | null })
                  }
                  options={[
                    { value: "", label: m.tasks_repeat_none() },
                    ...REPEATS.map((repeat) => ({ value: repeat, label: REPEAT_LABELS[repeat]() })),
                  ]}
                />
              </Label>
              {task.repeat ? (
                <p className="m-0 self-end pb-2 text-[12px] text-muted">
                  {m.tasks_repeat_next({
                    when: dueLabel(
                      nextDue(task.dueDate, task.repeat, companyDay(new Date())),
                      null,
                      companyDay(new Date()),
                    ),
                  })}
                </p>
              ) : null}
            </div>
          )}
          {done ? null : (
            <TaskReminder
              key={`${task.id}-${task.dueDate}-${task.dueTime}`}
              task={task}
              onChange={(remindAt) => void save({ remindAt })}
            />
          )}
          <TaskChecklist
            items={task.checklist}
            onChange={(checklist) => void save({ checklist })}
          />
          <Label>
            {m.tasks_notes()}
            <Textarea
              value={notes}
              rows={4}
              placeholder={m.tasks_notes_placeholder()}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes !== task.notes && void save({ notes })}
            />
          </Label>
          {task.links.length || documentsConnected ? (
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-medium text-muted">{m.tasks_links()}</span>
              {task.links.map((link) => (
                <ItemLink
                  key={`${link.kind}-${link.ref}`}
                  item={link}
                  className="flex items-center gap-3 rounded-[10px] border border-border px-3 py-2.5 text-fg no-underline hover:bg-hover"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                    <LinkIcon kind={link.kind} />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{link.label}</span>
                    {link.detail ? (
                      <span className="truncate text-[12px] text-muted">{link.detail}</span>
                    ) : null}
                  </span>
                </ItemLink>
              ))}
              <LinkDocument
                onPick={(file) => {
                  if (task.links.some((link) => link.kind === "document" && link.ref === file.id))
                    return;
                  void save({ links: [...task.links, documentLink(file)] });
                  shareWith.task(task.assigneeId, file.id, task.accountId);
                }}
              />
            </div>
          ) : null}
          <span className="text-[12px] text-muted">
            {m.tasks_created_by({
              name: creator || "—",
              when: createdFormat.format(new Date(task.createdAt)),
            })}
          </span>
        </div>
      </div>
    </article>
  );
};
