/**
 * The way back from a move (archive, trash, spam, another folder): the mails go from where they
 * went back to where they were, and each keyword the move set or removed is turned the other way
 * ($junk set → removed, $notjunk removed → set, as "Kein Spam" does).
 */
import type { EmailSummary } from "@/model/jmap";
import { type Assignments, assignmentOf } from "./assignment";

export type MailMove = {
  accountId: string;
  ids: string[];
  from: string;
  to: string;
  keywords?: Record<string, true | null>;
  /** Beim Archivieren abgehakt (lib/assignment.ts `finishedByArchiving`); zurück wieder offen. */
  assignments?: Assignments;
  /** Aus „Geplant“ gelöscht: Der Versand ist gestoppt, zurück geht es nur als Entwurf. */
  unsent?: boolean;
};

export const reverseMove = (move: MailMove): MailMove => ({
  ...move,
  from: move.to,
  to: move.from,
  keywords: move.keywords
    ? Object.fromEntries(Object.entries(move.keywords).map(([key, on]) => [key, on ? null : true]))
    : undefined,
  assignments: move.assignments
    ? Object.fromEntries(
        Object.entries(move.assignments).map(([id, was]) => [id, { ...was, done: !was.done }]),
      )
    : undefined,
});

/**
 * The move narrowed to the mails that still lie where it put them: one moved on or deleted since
 * (a second notice, Wiedervorlage) stays where it is, instead of turning up in two folders. So does
 * an assignment someone changed since.
 */
export const stillMoved = (
  move: MailMove,
  current: Pick<EmailSummary, "id" | "mailboxIds" | "metadata">[],
): MailMove => {
  const there = current.filter((mail) => mail.mailboxIds[move.to]);
  const { assignments } = move;
  const unchanged = there.filter((mail) => {
    const now = assignmentOf(mail);
    const written = assignments?.[mail.id];
    return written && now.assignee === written.assignee && now.done === written.done;
  });
  return {
    ...move,
    ids: there.map((mail) => mail.id),
    ...(assignments
      ? { assignments: Object.fromEntries(unchanged.map(({ id }) => [id, assignments[id]!])) }
      : {}),
  };
};

/**
 * The last action that can be taken back, for `z`. A notice's "Rückgängig" takes back its own
 * action, even when a later one came since, and leaves the slot to that later one.
 */
export const createUndoSlot = <T>() => {
  // let: Der Platz selbst, er lebt zwischen set, take und drop, für `z` und die Hinweise.
  let last: T | undefined;
  return {
    set: (undo: T) => {
      last = undo;
    },
    /** The last one, once. */
    take: (): T | undefined => {
      const undo = last;
      last = undefined;
      return undo;
    },
    /** Forgets `undo` if it is the last one (its notice took it back). */
    drop: (undo: T) => {
      if (last === undo) last = undefined;
    },
  };
};
