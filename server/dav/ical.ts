/**
 * Tasks as iCalendar VTODO (RFC 5545) for CalDAV clients – Thunderbird, DAVx⁵ with tasks.org or
 * jtx Board, Apple Erinnerungen – and back. Times go out in UTC; times that come in are read in
 * the zone they name (UTC or a TZID), and those without a zone as Berlin time. What a task has
 * and VTODO has not (its checklist, links, column beyond open / in progress / done) stays in
 * Kontext. Pure.
 */

import { fold, utcStamp as utc, writeText } from "../../src/lib/ical-text";
import { lookup } from "../../src/lib/lookup";
import {
  berlinInstant,
  isCalendarDay,
  type Repeat,
  type Task,
  type TaskPriority,
  zonedInstant,
} from "../model/tasks";

export type Prop = { name: string; params: Record<string, string>; value: string };

/**
 * Wo der Wert beginnt: die Stelle des ersten Doppelpunkts außerhalb von Anführungszeichen, -1 ohne
 * einen (RFC 5545 §3.2: ein Parameterwert in Anführungszeichen darf ":" enthalten). Stück für Stück
 * statt mit einem einzigen Muster: eine Wiederholung über alle Parameter bricht bei sehr langen
 * Zeilen an der Grenze der Regex-Maschine ab.
 */
const colonOf = (line: string): number => {
  // Ein Stück in Anführungszeichen (auch ein offenes bis zum Zeilenende) oder ein Doppelpunkt.
  for (const mark of line.matchAll(/"[^"]*"?|:/g)) if (mark[0] === ":") return mark.index;
  return -1;
};

/** Lines unfolded (RFC 5545 §3.1), each split into name, parameters and value. */
export const parseLines = (text: string): Prop[] =>
  text
    .replace(/\r\n[ \t]/g, "")
    .replace(/\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const colon = colonOf(line);
      const head = colon < 0 ? line : line.slice(0, colon);
      const [name = "", ...rest] = head.split(";");
      const params = Object.fromEntries(
        rest.map((param) => {
          const [key = "", ...value] = param.split("=");
          return [key.toUpperCase(), value.join("=").replace(/^"|"$/g, "")];
        }),
      );
      return { name: name.toUpperCase(), params, value: colon < 0 ? "" : line.slice(colon + 1) };
    });

/** A TEXT value as written: "\n" a line break, "\;" "\," "\\" the characters themselves. */
const readText = (value: string) =>
  value.replace(/\\([\\;,nN])/g, (_, char: string) => (char.toLowerCase() === "n" ? "\n" : char));

const berlinParts = (date: Date) => {
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  const [day = "", time = ""] = local.split(" ");
  return { day, time };
};

/**
 * Tag und Uhrzeit eines Zeitpunkts in Berlin; null, wenn der Tag dort kein "YYYY-MM-DD" ist. Er
 * kann aus den vierstelligen Jahren fallen (31.12.9999, 23:59 UTC; Jahre vor 1000 schreibt Intl
 * kürzer; Jahre vor Christus schreibt es ohne Vorzeichen), und ein Zeitpunkt außerhalb dessen, was
 * ein Date fasst, hat keinen (sein Jahr ist NaN).
 */
const berlinDay = (at: Date): { day: string; time: string } | null => {
  if (!(at.getUTCFullYear() > 0)) return null;
  const local = berlinParts(at);
  return isCalendarDay(local.day) ? local : null;
};

const ianaZone = (name: string): string | null => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

/**
 * The IANA zone a TZID names, or Berlin when Intl does not know it: a TZID is any name the
 * VTIMEZONE beside it defines (RFC 5545 §3.2.19), e.g. Outlook's "W. Europe Standard Time".
 * A TZID with the globally unique prefix "/" (older Lightning's
 * "/mozilla.org/20070129_1/America/New_York", libical's "/freeassociation.sourceforge.net/…")
 * ends in the IANA name: the longest tail Intl knows.
 */
const knownZone = (tzid: string | undefined): string => {
  if (!tzid) return "Europe/Berlin";
  const parts = tzid.split("/");
  const tails = tzid.startsWith("/") ? parts.map((_, i) => parts.slice(i).join("/")) : [tzid];
  return tails.map((tail) => (tail ? ianaZone(tail) : null)).find(Boolean) ?? "Europe/Berlin";
};

/**
 * An iCalendar date or date-time as a day, and a time if it has one, in Berlin. A date-time is
 * UTC with "Z", local to its TZID with one, and floating (taken as Berlin) without
 * (RFC 5545 §3.3.5, forms 2, 3 and 1). A day or time that does not exist (31 April, month 13,
 * 25:00) is none: it would be stored as given and break the task list, or throw here.
 */
export const readDate = (prop: Prop): { day: string; time: string | null; at: Date } | null => {
  const match = prop.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z?))?$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, , z] = match;
  const day = `${y}-${mo}-${d}`;
  if (!isCalendarDay(day) || (h !== undefined && (+h > 23 || +mi! > 59))) return null;
  if (prop.params.VALUE === "DATE" || h === undefined) {
    return { day, time: null, at: berlinInstant(day, "08:00") };
  }
  const at = z
    ? new Date(Date.UTC(+y!, +mo! - 1, +d!, +h, +mi!))
    : zonedInstant(day, `${h}:${mi}`, knownZone(prop.params.TZID));
  // In Berlin kann der Tag ein anderer sein als im Wert.
  const local = berlinDay(at);
  return local && { ...local, at };
};

const RRULES: Record<Repeat, string> = {
  daily: "FREQ=DAILY",
  weekdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
  weekly: "FREQ=WEEKLY",
  monthly: "FREQ=MONTHLY",
  yearly: "FREQ=YEARLY",
};

const REPEAT_BY_FREQ: Record<string, Repeat> = {
  DAILY: "daily",
  WEEKLY: "weekly",
  MONTHLY: "monthly",
  YEARLY: "yearly",
};

/** A repeat Kontext knows, from an RRULE; anything finer (every second week …) is none. */
export const readRepeat = (rule: string): Repeat | null => {
  const parts = Object.fromEntries(
    rule.split(";").map((part) => part.split("=") as [string, string]),
  );
  if (parts.INTERVAL && parts.INTERVAL !== "1") return null;
  if (parts.COUNT || parts.UNTIL) return null;
  const weekdays = parts.BYDAY === "MO,TU,WE,TH,FR";
  if (weekdays && (parts.FREQ === "WEEKLY" || parts.FREQ === "DAILY")) return "weekdays";
  if (parts.BYDAY || parts.BYMONTHDAY || parts.BYMONTH) return null;
  return lookup(REPEAT_BY_FREQ, parts.FREQ ?? "") ?? null;
};

/** PRIORITY, wie Kontext es schreibt: je Bereich ein Wert, 1, 5 und 9 (RFC 5545, 3.8.1.9). */
const PRIORITY_VALUES: Record<TaskPriority, number> = { high: 1, medium: 5, low: 9 };

/** PRIORITY eines Clients: 1–4 hoch, 5 mittel, 6–9 niedrig; 0 (undefiniert) und alles andere ohne. */
export const readPriority = (value: string): TaskPriority | null => {
  if (!/^\d$/.test(value.trim())) return null;
  const level = Number(value);
  if (level === 0) return null;
  return level <= 4 ? "high" : level === 5 ? "medium" : "low";
};

/** The VTODO of a task, in a VCALENDAR of its own. */
export const toVtodo = (task: Task, uid: string): string => {
  const done = task.status === "done";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kontext//Aufgaben//DE",
    "BEGIN:VTODO",
    `UID:${uid}`,
    `DTSTAMP:${utc(new Date(task.updatedAt))}`,
    `CREATED:${utc(new Date(task.createdAt))}`,
    `LAST-MODIFIED:${utc(new Date(task.updatedAt))}`,
    `SUMMARY:${writeText(task.title)}`,
    ...(task.notes ? [`DESCRIPTION:${writeText(task.notes)}`] : []),
    `STATUS:${done ? "COMPLETED" : task.status === "open" ? "NEEDS-ACTION" : "IN-PROCESS"}`,
    ...(done
      ? ["PERCENT-COMPLETE:100", `COMPLETED:${utc(new Date(task.completedAt ?? task.updatedAt))}`]
      : []),
    ...(task.dueDate
      ? [
          task.dueTime
            ? `DUE:${utc(berlinInstant(task.dueDate, task.dueTime))}`
            : `DUE;VALUE=DATE:${task.dueDate.replace(/-/g, "")}`,
        ]
      : []),
    ...(task.repeat && task.dueDate ? [`RRULE:${RRULES[task.repeat]}`] : []),
    ...(task.priority ? [`PRIORITY:${PRIORITY_VALUES[task.priority]}`] : []),
    ...(task.remindAt && !done
      ? [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          `DESCRIPTION:${writeText(task.title)}`,
          `TRIGGER;VALUE=DATE-TIME:${utc(new Date(task.remindAt))}`,
          "END:VALARM",
        ]
      : []),
    "END:VTODO",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
};

/** What a client's VTODO says, as Kontext keeps it; null when it holds no VTODO. */
export type IncomingTodo = {
  uid: string;
  title: string;
  notes: string;
  /** done, in progress, or not yet started. */
  state: "done" | "doing" | "open";
  dueDate: string | null;
  dueTime: string | null;
  remindAt: string | null;
  repeat: Repeat | null;
  priority: TaskPriority | null;
};

/**
 * Die Eigenschaften der Aufgabe selbst und die ihrer ersten Erinnerung. Eine Erinnerung zählt,
 * wenn auf ihr BEGIN:VALARM ein END:VALARM folgt; eine offene fällt samt ihren Zeilen weg, auch
 * wenn vor ihrem Ende die nächste beginnt.
 */
const splitAlarms = (todo: Prop[]): { own: Prop[]; alarm: Prop[] | undefined } => {
  const own: Prop[] = [];
  const alarms: Prop[][] = [];
  // let: Die Erinnerung, in der die Zeile steht (null außerhalb). Der Zustand eines Parsers, den
  // BEGIN und END umschalten; eine Schleife liest hier klarer als das Rechnen mit Indizes.
  let open: Prop[] | null = null;
  for (const prop of todo) {
    if (prop.name === "BEGIN" && prop.value.toUpperCase() === "VALARM") open = [];
    else if (prop.name === "END" && prop.value.toUpperCase() === "VALARM") {
      if (open) alarms.push(open);
      open = null;
    } else if (open) open.push(prop);
    else own.push(prop);
  }
  return { own, alarm: alarms[0] };
};

export const readVtodo = (text: string): IncomingTodo | null => {
  const props = parseLines(text);
  const start = props.findIndex((p) => p.name === "BEGIN" && p.value.toUpperCase() === "VTODO");
  if (start < 0) return null;
  const end = props.findIndex(
    (p, i) => i > start && p.name === "END" && p.value.toUpperCase() === "VTODO",
  );
  const { own, alarm } = splitAlarms(props.slice(start + 1, end < 0 ? undefined : end));
  const get = (name: string) => own.find((prop) => prop.name === name);
  const status = get("STATUS")?.value.toUpperCase();
  const due = get("DUE") ? readDate(get("DUE")!) : null;
  const trigger = alarm?.find((prop) => prop.name === "TRIGGER");
  const remindAt = trigger ? triggerAt(trigger, due?.at ?? null) : null;
  return {
    uid: get("UID")?.value ?? "",
    title:
      readText(get("SUMMARY")?.value ?? "")
        .trim()
        .slice(0, 300) || "Ohne Titel",
    notes: readText(get("DESCRIPTION")?.value ?? "").slice(0, 10_000),
    state:
      status === "COMPLETED" || status === "CANCELLED" || get("COMPLETED")
        ? "done"
        : status === "IN-PROCESS"
          ? "doing"
          : "open",
    dueDate: due?.day ?? null,
    dueTime: due?.time ?? null,
    remindAt: remindAt?.toISOString() ?? null,
    repeat: get("RRULE") ? readRepeat(get("RRULE")!.value) : null,
    priority: readPriority(get("PRIORITY")?.value ?? ""),
  };
};

/** "-PT15M", "-P1D", "PT0S": a duration before (or after) the due time. */
const duration = (value: string): number | null => {
  const match = value.match(
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/,
  );
  if (!match) return null;
  const [, sign, w, d, h, m, s] = match;
  const ms =
    (((+(w ?? 0) * 7 + +(d ?? 0)) * 24 + +(h ?? 0)) * 60 + +(m ?? 0)) * 60_000 + +(s ?? 0) * 1000;
  return sign === "-" ? -ms : ms;
};

/**
 * Wann eine Erinnerung fällig ist: ein Zeitpunkt (VALUE=DATE-TIME) oder eine Dauer vor oder nach
 * der Fälligkeit (RFC 5545 §3.8.6.3). Keine, wenn ihr Zeitpunkt in Berlin kein Tag "YYYY-MM-DD"
 * ist: Für beide Formen gilt dieselbe Grenze.
 */
const triggerAt = (trigger: Prop, due: Date | null): Date | null => {
  if (trigger.params.VALUE === "DATE-TIME") return readDate(trigger)?.at ?? null;
  const offset = duration(trigger.value);
  if (offset === null || !due) return null;
  const at = new Date(due.getTime() + offset);
  return berlinDay(at) ? at : null;
};
