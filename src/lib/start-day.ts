/**
 * Was auf der Startseite steht: aus dem, was Mail, Kalender, Aufgaben, Telefon und Chat schon
 * geladen haben, das, was heute ansteht. Rein; Tage gelten in Europe/Berlin.
 */
import type { PhoneCall } from "../../server/model/phone";
import type { Task } from "../../server/model/tasks";
import { assignmentOf } from "./assignment";
import type { ChannelSummary } from "./chat";
import { addDays, dateKey, fromLocal, minutesInDay } from "./jscalendar";
import { type InboxMail, NEW_MAIL_DAYS } from "./notifications";
import { toE164 } from "./phone";
import { assignedToMe, calendarTasks } from "./task-context";
import { dueGroup } from "./tasks";

/** Für „Guten Morgen“, „Guten Tag“ und „Guten Abend“. */
export const dayPart = (now: Date): "morning" | "day" | "evening" => {
  const hour = minutesInDay(now, dateKey(now)) / 60;
  if (hour >= 5 && hour < 12) return "morning";
  return hour >= 12 && hour < 18 ? "day" : "evening";
};

/** Was heute noch läuft oder kommt, auch ein Termin, der schon gestern begann. */
export const todaysEvents = <T extends { start: Date; end: Date }>(events: T[], now: Date): T[] => {
  const midnight = fromLocal(`${addDays(dateKey(now), 1)}T00:00:00`);
  return events
    .filter((event) => event.end > now && event.start < midnight)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
};

/** Der nächste Termin nach heute, wenn heute keiner mehr ist. */
export const nextEvent = <T extends { start: Date; end: Date }>(
  events: T[],
  now: Date,
): T | undefined =>
  todaysEvents(events, now).length
    ? undefined
    : [...events].sort((a, b) => a.start.getTime() - b.start.getTime())[0];

/**
 * Termine und offene Einladungen in zusammen `rows` Zeilen: Zwei bleiben den Einladungen, sonst
 * verschwände an einem vollen Tag, was auf eine Antwort wartet.
 */
export const withInvitations = <E, I>(events: E[], invitations: I[], rows: number) => {
  const shown = events.slice(0, rows - Math.min(invitations.length, 2));
  return { events: shown, invitations: invitations.slice(0, rows - shown.length) };
};

/**
 * Meine Aufgaben: überfällige (die älteste zuerst), die von heute, neu zugewiesene, dann die der
 * nächsten Tage.
 */
export const startTasks = (
  tasks: Task[],
  me: string,
  now: Date,
): { list: Task[]; overdue: number } => {
  const today = dateKey(now);
  const dated = calendarTasks(tasks, me, today);
  const overdue = dated
    .filter((entry) => entry.overdue)
    .map(({ task }) => task)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const inGroup = (group: string) =>
    dated.map(({ task }) => task).filter((task) => dueGroup(task.dueDate, today) === group);
  const list = [
    ...overdue,
    ...inGroup("today"),
    ...assignedToMe(tasks, me, now),
    ...inGroup("week"),
  ];
  return { list: [...new Set(list)], overdue: overdue.length };
};

/** Ohne die offenen Mails von `me`: Die stehen unter „Mir zugewiesen“. */
export const mailsBesideAssigned = (mails: InboxMail[], me: string): InboxMail[] =>
  mails.filter(({ email }) => {
    const { assignee, done } = assignmentOf(email);
    return assignee !== me || done;
  });

/** Ohne die Mails, die schon woanders auf der Seite stehen. */
export const mailsBeside = (mails: InboxMail[], shown: InboxMail[]): InboxMail[] => {
  const keyOf = ({ accountId, email }: InboxMail) => `${accountId}/${email.id}`;
  const there = new Set(shown.map(keyOf));
  return mails.filter((mail) => !there.has(keyOf(mail)));
};

/** Wie viele seit dem letzten Besuch (ms) kamen; ohne früheren Besuch (0) ist das keine Angabe. */
export const newSince = (mails: InboxMail[], visit: number): number =>
  visit ? mails.filter(({ email }) => Date.parse(email.receivedAt) > visit).length : 0;

const spokenTo = (call: PhoneCall) => call.outcome === "answered" || call.outcome === "elsewhere";

/**
 * Verpasste Anrufe der letzten Tage, je Nummer der letzte. Wer danach mit der Nummer gesprochen
 * hat, ob angerufen oder angenommen, für den ist sie erledigt.
 */
export const missedCalls = (calls: PhoneCall[], now: Date): PhoneCall[] => {
  const since = now.getTime() - NEW_MAIL_DAYS * 86_400_000;
  const latest = [...calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const sameNumber = (a: PhoneCall, b: PhoneCall) =>
    a.remote !== "" && toE164(a.remote) === toE164(b.remote);
  return latest.filter(
    (call, index) =>
      call.direction === "in" &&
      call.outcome === "missed" &&
      Date.parse(call.startedAt) >= since &&
      !latest
        .slice(0, index)
        .some(
          (later) =>
            sameNumber(later, call) &&
            (spokenTo(later) || (later.direction === "in" && later.outcome === "missed")),
        ),
  );
};

/** Ungelesene Unterhaltungen, die mit einer Erwähnung zuerst, dann die neuesten; stumme nicht. */
export const unreadChannels = (channels: ChannelSummary[]): ChannelSummary[] =>
  channels
    .filter((channel) => channel.unread > 0 && !channel.muted)
    .sort(
      (a, b) =>
        Number(b.mentions > 0) - Number(a.mentions > 0) ||
        (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""),
    );
