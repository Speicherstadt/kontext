/**
 * Tasks as the app shows them: the views (mine, today, upcoming, done), groups by due date, the
 * order on the board, the quick entry ("Rückruf Hoffmann !hoch morgen") and a task from a mail. Pure;
 * what a task is: server/model/tasks.ts. Days are "YYYY-MM-DD" in the company's time zone.
 */
import type { EmailSummary } from "@/model/jmap";
import { m } from "@/paraglide/messages";
import type {
  BoardColumn,
  BoardSort,
  NewTask,
  Repeat,
  Task,
  TaskLink,
  TaskPriority,
  TaskStatus,
} from "../../server/model/tasks";
import {
  boardKey,
  DEFAULT_COLUMNS,
  isCalendarDay,
  nextDue,
  REPEATS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "../../server/model/tasks";
import { displayName } from "./format";
import { addDays, dateKey } from "./jscalendar";
import { LOCALE } from "./locale";

export {
  type BoardColumn,
  type BoardSort,
  boardKey,
  DEFAULT_COLUMNS,
  type NewTask,
  REPEATS,
  type Repeat,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Task,
  type TaskLink,
  type TaskPriority,
  type TaskStatus,
};

export type TaskView = "mine" | "today" | "upcoming" | "done";

const BUILT_IN_LABELS: Record<string, () => string> = {
  open: m.tasks_status_open,
  doing: m.tasks_status_doing,
  waiting: m.tasks_status_waiting,
  done: m.tasks_status_done,
};

/** A column's name: its own, else the app's for a built-in one. */
export const columnLabel = (column: BoardColumn): string =>
  column.name || BUILT_IN_LABELS[column.id]?.() || column.id;

export const REPEAT_LABELS: Record<Repeat, () => string> = {
  daily: m.tasks_repeat_daily,
  weekdays: m.tasks_repeat_weekdays,
  weekly: m.tasks_repeat_weekly,
  monthly: m.tasks_repeat_monthly,
  yearly: m.tasks_repeat_yearly,
};

export const PRIORITY_LABELS: Record<TaskPriority, () => string> = {
  high: m.tasks_priority_high,
  medium: m.tasks_priority_medium,
  low: m.tasks_priority_low,
};

/** A new column's id: "c-" and letters from its name, made unique. */
export const newColumnId = (name: string, taken: string[]): string => {
  const base = `c-${
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 16) || "spalte"
  }`.padEnd(6, "x");
  if (!taken.includes(base)) return base;
  // let: Cursor über die Nummern, bis eine frei ist; so viele Versuche wie vergebene Ids
  let n = 2;
  while (taken.includes(`${base}${n}`)) n++;
  return `${base}${n}`;
};

/** Assigned to me, or in my own mailbox with nobody assigned. */
export const isMine = (task: Task, me: string): boolean =>
  task.assigneeId === me || (task.accountId === me && task.assigneeId === null);

/**
 * Whether a task shows in a view. What was ticked off today stays in "mine" and "today", struck
 * through at the end, so one sees what just happened.
 */
export const inView = (task: Task, view: TaskView, me: string, today: string): boolean => {
  if (!isMine(task, me)) return false;
  if (view === "done") return task.status === "done";
  if (task.status === "done") {
    return (
      view !== "upcoming" &&
      task.completedAt !== null &&
      dateKey(new Date(task.completedAt)) === today
    );
  }
  if (view === "today") return task.dueDate !== null && task.dueDate <= today;
  if (view === "upcoming") return task.dueDate !== null && task.dueDate > today;
  return true;
};

/**
 * Whether a task matches the search: every word in its title, notes, checklist or the name of the
 * person it is assigned to, in any case ("hoffmann rückruf").
 */
export const taskMatches = (task: Task, words: string, assignee: string | null): boolean => {
  const text = [task.title, task.notes, ...task.checklist.map((item) => item.text), assignee ?? ""]
    .join(" ")
    .toLocaleLowerCase("de");
  return words
    .toLocaleLowerCase("de")
    .split(/\s+/)
    .every((word) => text.includes(word));
};

export type DueGroup = "overdue" | "today" | "week" | "later" | "none";

export const dueGroup = (dueDate: string | null, today: string): DueGroup => {
  if (!dueDate) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return dueDate <= addDays(today, 6) ? "week" : "later";
};

const GROUP_LABELS: Record<DueGroup, () => string> = {
  overdue: m.tasks_group_overdue,
  today: m.tasks_group_today,
  week: m.tasks_group_week,
  later: m.tasks_group_later,
  none: m.tasks_group_none,
};

const PRIORITY_RANKS: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

/** Where a priority comes in an order: high first, then medium, low, and none last. */
export const priorityRank = (priority: TaskPriority | null): number =>
  priority ? PRIORITY_RANKS[priority] : 3;

const byPriority = (a: Task, b: Task) => priorityRank(a.priority) - priorityRank(b.priority);

/** By due day, then time; without either last. */
const byDueDay = (a: Task, b: Task) =>
  (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
  (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99");

const byPosition = (a: Task, b: Task) => a.position - b.position;

const byDue = (a: Task, b: Task) => byDueDay(a, b) || byPosition(a, b);

/** The list's sections, in this order, empty ones left out; done ones newest first. */
export const groupByDue = (
  tasks: Task[],
  today: string,
): { group: DueGroup | "done"; label: string; tasks: Task[] }[] => {
  const done = tasks
    .filter((task) => task.status === "done")
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const open = tasks.filter((task) => task.status !== "done");
  const groups = (Object.keys(GROUP_LABELS) as DueGroup[]).map((group) => ({
    group,
    label: GROUP_LABELS[group](),
    // Within a group the important ones first, each as due.
    tasks: open
      .filter((task) => dueGroup(task.dueDate, today) === group)
      .sort((a, b) => byPriority(a, b) || byDue(a, b)),
  }));
  return [...groups, { group: "done" as const, label: m.tasks_status_done(), tasks: done }].filter(
    (entry) => entry.tasks.length,
  );
};

const dayFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** Next Monday. */
const nextWeek = (today: string) => {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, (8 - weekday) % 7 || 7);
};

/** The days to pick a due date in one go: today, tomorrow, next Monday. */
export const quickDays = (today: string): { label: string; day: string }[] => [
  { label: m.tasks_quick_today(), day: today },
  { label: m.tasks_quick_tomorrow(), day: addDays(today, 1) },
  { label: m.tasks_quick_next_week(), day: nextWeek(today) },
];

/** "Heute", "Morgen, 14:00", "Fr., 30. Okt.". */
export const dueLabel = (dueDate: string | null, dueTime: string | null, today: string): string => {
  if (!dueDate) return "";
  const day =
    dueDate === today
      ? m.tasks_due_today()
      : dueDate === addDays(today, 1)
        ? m.tasks_due_tomorrow()
        : dueDate === addDays(today, -1)
          ? m.tasks_due_yesterday()
          : dayFormat.format(new Date(`${dueDate}T12:00:00Z`));
  return dueTime ? `${day}, ${dueTime}` : day;
};

/**
 * „Erledigt kommt sie wieder: Morgen“ unter der Wiederholung einer Aufgabe; null ohne Wiederholung
 * und wenn kein Tag mehr folgt.
 */
export const repeatHint = (
  task: Pick<Task, "dueDate" | "repeat">,
  today: string,
): string | null => {
  const next = task.repeat ? nextDue(task.dueDate, task.repeat, today) : null;
  return next ? m.tasks_repeat_next({ when: dueLabel(next, null, today) }) : null;
};

/**
 * One board column: the tasks of a status, in the board's order – as dragged, or by priority,
 * then as due.
 */
export const column = (tasks: Task[], status: TaskStatus, sort: BoardSort = "manual"): Task[] =>
  tasks
    .filter((task) => task.status === status)
    .sort(sort === "priority" ? (a, b) => byPriority(a, b) || byDue(a, b) : byPosition);

/**
 * What dropping a card on a board changes, or null for nothing. By hand it takes the place
 * between its new neighbours (`others`: the column without it); on a board by priority the
 * order is given, so only a move into another column counts, to that column's end.
 */
export const dropPatch = (
  task: Pick<Task, "status">,
  status: TaskStatus,
  index: number,
  others: Pick<Task, "position">[],
  sort: BoardSort,
): { status: TaskStatus; position?: number } | null => {
  if (sort === "priority") return task.status === status ? null : { status };
  return {
    status,
    position: positionBetween(others[index - 1]?.position, others[index]?.position),
  };
};

/** A position between two neighbours (either may be missing), for dropping in between. */
export const positionBetween = (before?: number, after?: number): number => {
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
};

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** Tage bis zum nächsten Wochentag (0 = Sonntag); der heutige zählt eine Woche später. */
const nextWeekday =
  (weekday: number) =>
  (today: string): number =>
    (weekday - weekdayOf(today) + 7) % 7 || 7;

/** Die Wörter einer Woche, ab Sonntag, als Einträge der Tabelle. */
const weekdays = (names: string[]) =>
  Object.fromEntries(names.map((name, weekday) => [name, nextWeekday(weekday)]));

const inDays =
  (days: number) =>
  (): number =>
    days;

/**
 * Tag-Wörter der Schnelleingabe: Wort → Tage ab heute. Deutsch und Englisch stehen nebeneinander,
 * unabhängig von der Sprache der Oberfläche; ein weiteres Wort ist ein Eintrag hier. Englische
 * Kurzformen (mon, sat) fehlen mit Absicht: Sie stießen mit Titeln wie „Kabel Sat“ zusammen.
 */
const DAY_WORDS: Record<string, (today: string) => number> = {
  heute: inDays(0),
  morgen: inDays(1),
  übermorgen: inDays(2),
  today: inDays(0),
  tomorrow: inDays(1),
  ...weekdays(["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"]),
  ...weekdays(["so", "mo", "di", "mi", "do", "fr", "sa"]),
  ...weekdays(["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]),
};

/** Kürzel der Schnelleingabe je Feld; ein weiteres Kürzel ist ein Eintrag hier. */
const PRIORITY_SHORTCUTS: Record<string, TaskPriority> = {
  "!hoch": "high",
  "!mittel": "medium",
  "!niedrig": "low",
  "!high": "high",
  "!medium": "medium",
  "!low": "low",
};

/**
 * Der Eintrag eines Worts (Groß-/Kleinschreibung egal) oder undefined. hasOwn statt `in`: `in`
 * fände auch geerbte Schlüssel wie „constructor“.
 */
const lookup = <T>(table: Record<string, T>, word: string): T | undefined => {
  const key = word.toLowerCase();
  return Object.hasOwn(table, key) ? table[key] : undefined;
};

/**
 * Nimmt die Kürzel einer Tabelle (Groß-/Kleinschreibung egal) aus dem Text, wo sie auch stehen;
 * das letzte gilt. Ohne Kürzel oder wenn sonst nichts bleibt, bleibt der Text wie getippt.
 */
const takeShortcut = <T>(
  text: string,
  shortcuts: Record<string, T>,
): { rest: string; value: T | null } => {
  const isShortcut = (word: string) => lookup(shortcuts, word) !== undefined;
  const words = text.trim().split(/\s+/);
  const kept = words.filter((word) => !isShortcut(word));
  if (kept.length === words.length || kept.length === 0) return { rest: text, value: null };
  const last = words.findLast(isShortcut)!;
  return { rest: kept.join(" "), value: lookup(shortcuts, last)! };
};

/**
 * "Rückruf Hoffmann !hoch morgen" → Titel, Priorität und Tag: ein Kürzel "!hoch", "!mittel" oder
 * "!niedrig" (englisch "!high", "!medium", "!low") irgendwo, dazu als letztes Wort "heute", "morgen",
 * "übermorgen", ein Wochentag (der nächste) oder ein Datum "30.10." / "30.10.2026"; englisch "today",
 * "tomorrow", "monday" bis "sunday".
 */
export const parseQuickAdd = (
  text: string,
  today: string,
): { title: string; dueDate: string | null; priority: TaskPriority | null } => {
  const { rest: withoutPriority, value: priority } = takeShortcut(text, PRIORITY_SHORTCUTS);
  return { ...parseDueDate(withoutPriority, today), priority };
};

const parseDueDate = (text: string, today: string): { title: string; dueDate: string | null } => {
  const trimmed = text.trim();
  const match = trimmed.match(/^(.*\S)\s+(\S+)$/);
  if (!match) return { title: trimmed, dueDate: null };
  const [, rest, word] = match as unknown as [string, string, string];
  const key = word.toLowerCase().replace(/[.,]$/, "");
  const daysAhead = lookup(DAY_WORDS, key);
  if (daysAhead) return { title: rest, dueDate: addDays(today, daysAhead(today)) };
  const date = word.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})?$/);
  if (date) {
    const [, d, mo, y] = date as unknown as [string, string, string, string | undefined];
    const monthDay = `${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    const thisYear = `${y ?? today.slice(0, 4)}-${monthDay}`;
    // "5.1." in December means next January.
    const day = !y && thisYear < today ? `${Number(today.slice(0, 4)) + 1}-${monthDay}` : thisYear;
    // "31.4." or "5.13." is no day: it stays part of the title, like any other last word.
    if (isCalendarDay(day)) return { title: rest, dueDate: day };
  }
  return { title: trimmed, dueDate: null };
};

/** "AW: Re: Angebot" → "Angebot", for a task's title. */
export const plainSubject = (subject: string): string =>
  subject.replace(/^(\s*(re|aw|wg|fwd?|antw)\s*:\s*)+/i, "").trim();

/** The link from a task to a mail (its whole conversation). */
export const mailLink = (accountId: string, email: EmailSummary): TaskLink => ({
  kind: "mail",
  accountId,
  ref: email.id,
  threadId: email.threadId ?? null,
  label: email.subject || m.mail_no_subject(),
  detail: displayName(email.from?.[0]),
});

/** The tasks about a mail, through any mail of its conversation. */
export const tasksOfMail = (tasks: Task[], emailId: string, threadId: string | null): Task[] =>
  tasks.filter((task) =>
    task.links.some(
      (link) =>
        link.kind === "mail" && (link.ref === emailId || (threadId && link.threadId === threadId)),
    ),
  );
