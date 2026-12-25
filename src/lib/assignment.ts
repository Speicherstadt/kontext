/**
 * Who takes care of a mail in a shared mailbox, and whether it is done: kept on the mail itself as
 * shared JMAP Object Metadata (draft-ietf-jmap-metadata), which every member of the mailbox sees
 * and Email/query filters on (Stalwart 1.0, crates/jmap/src/email/query.rs). Pure.
 *
 * The values live in Kontext's own namespace, a domain name as vendor namespaces need
 * (crates/types/src/metadata/registry.rs). Stalwart patches inside a namespace only once it
 * exists, so the whole namespace is written each time.
 */
import type { EmailSummary, Mailbox } from "@/model/jmap";
import { canAssignIn } from "./mailboxes";

export const ASSIGNMENT_NAMESPACE = "kontext.firsttris.github.io";

/** The person (principal id, in Stalwart also the account id) and whether it is done. */
export type Assignment = { assignee: string | null; done: boolean };

type Stored = { assignee?: unknown; state?: unknown };

export const assignmentOf = (email: Pick<EmailSummary, "metadata">): Assignment => {
  const stored = (email.metadata?.[ASSIGNMENT_NAMESPACE] ?? {}) as Stored;
  return {
    assignee: typeof stored.assignee === "string" && stored.assignee ? stored.assignee : null,
    done: stored.state === "done",
  };
};

/** Mir zugewiesen und noch offen. */
export const isMine = (email: Pick<EmailSummary, "metadata">, me: string | undefined): boolean => {
  const { assignee, done } = assignmentOf(email);
  return Boolean(me) && assignee === me && !done;
};

/** The Email/set patch that stores `next`; nothing left removes the namespace. */
export const assignmentPatch = (next: Assignment): Record<string, unknown> => {
  const value = {
    ...(next.assignee ? { assignee: next.assignee } : {}),
    ...(next.done ? { state: "done" } : {}),
  };
  return { [`metadata/${ASSIGNMENT_NAMESPACE}`]: Object.keys(value).length ? value : null };
};

/** The mail with `next` in its metadata, for the cached lists before the server answers. */
export const withAssignment = <T extends Pick<EmailSummary, "metadata">>(
  email: T,
  next: Assignment,
): T => {
  const value = assignmentPatch(next)[`metadata/${ASSIGNMENT_NAMESPACE}`];
  const { [ASSIGNMENT_NAMESPACE]: _, ...others } = email.metadata ?? {};
  return {
    ...email,
    metadata: value
      ? { ...others, [ASSIGNMENT_NAMESPACE]: value as Record<string, unknown> }
      : others,
  };
};

/**
 * Whom a mail in a shared mailbox can be given to: its members, as far as they are known (the
 * server reads them, JMAP has no members), and whoever has it now; otherwise everyone.
 */
export const assignablePeople = <P extends { id: string }>(
  people: P[],
  memberIds: string[] | undefined,
  assignee: string | null,
): P[] =>
  memberIds
    ? people.filter((person) => memberIds.includes(person.id) || person.id === assignee)
    : people;

/** Wer welche Mail hat, nach Mail-Id: was ein Verschieben mit dem Ordner zusammen schreibt. */
export type Assignments = Record<string, Assignment>;

/**
 * Was beim Archivieren nach `archive` als erledigt gilt: die offenen Mails von `me`. Stalwart
 * verlangt das Recht dazu in jedem Ordner der Mail und im neuen, sonst lehnte es das Verschieben
 * mit ab (crates/jmap/src/email/set.rs, `may_write_shared`).
 */
export const finishedByArchiving = (
  mails: Pick<EmailSummary, "id" | "mailboxIds" | "metadata">[],
  mailboxes: Mailbox[],
  archive: string,
  me: string,
): Assignments => {
  const mayAssign = (id: string) => mailboxes.some((box) => box.id === id && canAssignIn(box));
  return Object.fromEntries(
    mails
      .filter(
        (mail) => isMine(mail, me) && [...Object.keys(mail.mailboxIds), archive].every(mayAssign),
      )
      .map((mail) => [mail.id, { assignee: me, done: true }]),
  );
};

/** "Mir zugewiesen": the open ones of `me`; "Offen": everything not done. */
export type AssignmentView = "mine" | "open";

const done = { metadataTextEquals: { path: `${ASSIGNMENT_NAMESPACE}/state`, value: "done" } };

/** The Email/query conditions of a view (RFC 8620 FilterCondition, joined with AND). */
export const assignmentConditions = (
  view: AssignmentView,
  me: string,
): Record<string, unknown>[] => {
  const notDone = { operator: "NOT", conditions: [done] };
  return view === "mine"
    ? [{ metadataTextEquals: { path: `${ASSIGNMENT_NAMESPACE}/assignee`, value: me } }, notDone]
    : [notDone];
};
