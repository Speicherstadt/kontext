/** Changing mails and folders on top of the JMAP client (RFC 8621): keywords, moves, copies, deletes. */

import {
  ASSIGNMENT_NAMESPACE,
  type Assignment,
  type Assignments,
  assignmentPatch,
} from "@/lib/assignment";
import type { MailMove } from "@/lib/undo-move";
import { assertSetOk, type JmapClient } from "./client";
import type { EmailSummary } from "./types";

type Updated = Record<string, unknown> & {
  notUpdated?: Record<string, { type: string; description?: string }> | null;
};

const setEmails = (
  client: JmapClient,
  accountId: string,
  ids: string[],
  patch: Record<string, unknown>,
  assignments: Assignments = {},
) =>
  client.call<Updated>("Email/set", {
    accountId,
    update: Object.fromEntries(
      ids.map((id) => {
        const assignment = assignments[id];
        return [id, assignment ? { ...patch, ...assignmentPatch(assignment) } : patch];
      }),
    ),
  });

const updateEmails = async (...change: Parameters<typeof setEmails>): Promise<void> =>
  assertSetOk(await setEmails(...change), "Email/set");

export const setKeyword = (
  client: JmapClient,
  accountId: string,
  ids: string[],
  keyword: string,
  on: boolean,
) => updateEmails(client, accountId, ids, { [`keywords/${keyword}`]: on ? true : null });

/** Who takes care of a mail and whether it is done (src/lib/assignment.ts). */
export const setAssignment = (
  client: JmapClient,
  accountId: string,
  id: string,
  assignment: Assignment,
) => updateEmails(client, accountId, [id], assignmentPatch(assignment));

/** The patch that moves a mail; `keywords` are set (true) or removed (null) with it. */
export const movePatch = (
  fromMailboxId: string,
  toMailboxId: string,
  keywords: Record<string, true | null> = {},
): Record<string, true | null> => ({
  [`mailboxIds/${fromMailboxId}`]: null,
  [`mailboxIds/${toMailboxId}`]: true,
  ...Object.fromEntries(Object.entries(keywords).map(([key, on]) => [`keywords/${key}`, on])),
});

/**
 * Moves mails to another folder, with `keywords` and `assignments` in the same call, so all of it
 * happens or nothing.
 */
export const moveEmails = (
  client: JmapClient,
  accountId: string,
  ids: string[],
  fromMailboxId: string,
  toMailboxId: string,
  keywords: Record<string, true | null> = {},
  assignments: Assignments = {},
) =>
  updateEmails(
    client,
    accountId,
    ids,
    movePatch(fromMailboxId, toMailboxId, keywords),
    assignments,
  );

/**
 * Verschiebt Mails und antwortet mit dem, was ging, für „Rückgängig“: `Email/set` führt jede Mail für
 * sich aus (RFC 8620 §5.3), etwa eine inzwischen gelöschte hält die übrigen nicht auf. Ging keine,
 * wirft es.
 */
export const moveWhatGoes = async (client: JmapClient, move: MailMove): Promise<MailMove> => {
  const { accountId, ids, from, to, keywords, assignments } = move;
  const patch = movePatch(from, to, keywords);
  const result = await setEmails(client, accountId, ids, patch, assignments);
  const failed = result.notUpdated ?? {};
  const [first] = Object.values(failed);
  const moved = ids.filter((id) => !failed[id]);
  if (!moved.length || !first) {
    assertSetOk(result, "Email/set");
    return { ...move, refused: undefined };
  }
  const reason = first.description ?? first.type;
  return {
    ...move,
    ids: moved,
    ...(assignments && {
      assignments: Object.fromEntries(
        Object.entries(assignments).filter(([id]) => moved.includes(id)),
      ),
    }),
    refused: { count: ids.length - moved.length, total: ids.length, reason },
  };
};

type Whereabouts = Pick<EmailSummary, "id" | "mailboxIds" | "metadata">;

/**
 * Which folders the mails lie in now, and who has them; a mail deleted since is missing from the
 * answer (a standard /get, RFC 8620 §5.1: unknown ids go into `notFound`).
 */
export const getWhereabouts = async (
  client: JmapClient,
  accountId: string,
  ids: string[],
): Promise<Whereabouts[]> => {
  const { list } = await client.call<{ list: Whereabouts[] }>("Email/get", {
    accountId,
    ids,
    properties: ["mailboxIds", `metadata/${ASSIGNMENT_NAMESPACE}`],
  });
  return list;
};

/**
 * Into Spam with $junk, or out of it with $notjunk (RFC 8621 §2, IANA keywords). Stalwart trains
 * its spam filter on both, the folder move and the keyword (crates/jmap/src/email/set.rs).
 */
export const JUNK_KEYWORDS = {
  spam: { $junk: true, $notjunk: null },
  notSpam: { $junk: null, $notjunk: true },
} as const;

/**
 * Moves mails into another account (e.g. from info@ into the own mailbox): Email/copy with
 * onSuccessDestroyOriginal (RFC 8620 §5.4, RFC 8621 §4.7). The copy keeps only the keywords and
 * the date it is given, so read and flagged are passed along.
 */
export const copyEmails = async (
  client: JmapClient,
  fromAccountId: string,
  toAccountId: string,
  emails: Pick<EmailSummary, "id" | "keywords" | "receivedAt">[],
  toMailboxId: string,
): Promise<void> => {
  const responses = await client.request([
    [
      "Email/copy",
      {
        fromAccountId,
        accountId: toAccountId,
        onSuccessDestroyOriginal: true,
        create: Object.fromEntries(
          emails.map((email, index) => [
            `c${index}`,
            {
              id: email.id,
              mailboxIds: { [toMailboxId]: true },
              keywords: email.keywords,
              receivedAt: email.receivedAt,
            },
          ]),
        ),
      },
      "0",
    ],
  ]);
  // The copy's response, then the implicit Email/set that removes the originals.
  for (const [name, result] of responses) assertSetOk(result, name);
};

export const destroyEmails = async (
  client: JmapClient,
  accountId: string,
  ids: string[],
): Promise<void> => {
  assertSetOk(await client.call("Email/set", { accountId, destroy: ids }), "Email/set");
};

export const createMailbox = async (
  client: JmapClient,
  accountId: string,
  name: string,
  parentId: string | null,
  {
    role,
    sortOrder,
    shareWith,
  }: { role?: string; sortOrder?: number; shareWith?: Record<string, unknown> } = {},
): Promise<string> => {
  const result = await client.call<{ created?: Record<string, { id: string }> }>("Mailbox/set", {
    accountId,
    create: {
      m: {
        name,
        parentId,
        ...(role && { role }),
        ...(sortOrder && { sortOrder }),
        ...(shareWith && { shareWith }),
      },
    },
  });
  assertSetOk(result, "Mailbox/set");
  return result.created!.m!.id;
};
