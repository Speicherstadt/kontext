/**
 * What can be done with mails: read, flag, categorise, move, archive, delete, mark as spam. The
 * cached lists change at once and are loaded again when the server answered.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useMe } from "@/directory/queries";
import {
  copyEmails,
  createMailbox,
  getWhereabouts,
  JUNK_KEYWORDS,
  listMailboxes,
  moveWhatGoes,
  setAssignment,
  setKeyword,
} from "@/jmap/mail";
import { loadMoveLoss } from "@/jmap/move-loss";
import type { EmailDetail, EmailSummary, Mailbox } from "@/jmap/types";
import { type Assignment, finishedByArchiving, withAssignment } from "@/lib/assignment";
import { findRole } from "@/lib/mailboxes";
import { type MailMove, reverseMove, stillMoved } from "@/lib/undo-move";
import { adjustUnreadCounts, mailboxesKey, patchCachedEmails } from "@/mail-core/accounts";
import { refreshSenderHistory } from "@/mail-core/sender-history";
import { m } from "@/paraglide/messages";
import { useRemoveMutation, useWaiting } from "./scheduled-mails";

export type MoveTarget = { accountId: string; mailboxId: string };

/**
 * Moves mails into a folder of another mailbox: a copy there and a delete here. Both accounts'
 * lists are loaded again.
 */
const useCopyTo = () => {
  const client = useClient();
  const { assertMovable } = useWaiting();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      accountId,
      emails,
      target,
    }: {
      accountId: string;
      emails: EmailSummary[];
      target: MoveTarget;
    }) => {
      await assertMovable(
        accountId,
        emails.map((email) => email.id),
      );
      return copyEmails(client, accountId, target.accountId, emails, target.mailboxId);
    },
    onMutate: ({ accountId, emails }) =>
      patchCachedEmails(
        queryClient,
        accountId,
        emails.map((email) => email.id),
        () => null,
      ),
    onSettled: (_data, _error, { accountId, target }) =>
      Promise.all(
        [...new Set([accountId, target.accountId])].map((id) =>
          queryClient.invalidateQueries({ queryKey: [id] }),
        ),
      ),
  });
};

/** Keywords on or off ($seen, $flagged, categories), shown before the server answers. */
const useKeywordMutation = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      ids,
      keyword,
      on,
    }: {
      accountId: string;
      ids: string[];
      keyword: string;
      on: boolean;
    }) => setKeyword(client, accountId, ids, keyword, on),
    onMutate: ({ accountId, ids, keyword, on }) => {
      if (keyword === "$seen") adjustUnreadCounts(queryClient, accountId, ids, on);
      const switched = <T extends EmailSummary>(email: T): T => ({
        ...email,
        keywords: on
          ? { ...email.keywords, [keyword]: true }
          : Object.fromEntries(Object.entries(email.keywords).filter(([key]) => key !== keyword)),
      });
      patchCachedEmails(queryClient, accountId, ids, switched);
      // The open mail too, so its menu and chips follow at once.
      for (const id of ids) {
        queryClient.setQueryData<EmailDetail>([accountId, "email", id], (email) =>
          email ? switched(email) : email,
        );
      }
    },
    onSettled: (_data, _error, { accountId }) =>
      queryClient.invalidateQueries({ queryKey: [accountId] }),
  });
};

/** Who takes care of a mail in a shared mailbox, shown before the server answers. */
const useAssignMutation = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, id, next }: { accountId: string; id: string; next: Assignment }) =>
      setAssignment(client, accountId, id, next),
    onMutate: ({ accountId, id, next }) => {
      patchCachedEmails(queryClient, accountId, [id], (email) => withAssignment(email, next));
      queryClient.setQueryData<EmailDetail>([accountId, "email", id], (email) =>
        email ? withAssignment(email, next) : email,
      );
    },
    onSettled: (_data, _error, { accountId }) =>
      queryClient.invalidateQueries({ queryKey: [accountId] }),
  });
};

type ArchiveOptions = { keepAssigned?: boolean };

/**
 * Answers with the move it made, so it can be taken back (`reverseMove`). Into the archive, it also
 * ticks off what is assigned to me, unless the move says itself what to write.
 */
const useMoveMutation = () => {
  const client = useClient();
  const { assertMovable } = useWaiting();
  const queryClient = useQueryClient();
  const me = useMe();
  return useMutation({
    mutationFn: async ({ assignments: given, ...move }: MailMove): Promise<MailMove> => {
      const { accountId, ids, to } = move;
      const { mails, mailboxes } = await assertMovable(accountId, ids);
      const archiving = accountId !== me && findRole(mailboxes, "archive")?.id === to;
      const assignments = given ?? (archiving ? finishedByArchiving(mails, mailboxes, to, me) : {});
      const ticked = Object.keys(assignments).length ? { ...move, assignments } : move;
      return moveWhatGoes(client, ticked);
    },
    onMutate: ({ accountId, ids }) => patchCachedEmails(queryClient, accountId, ids, () => null),
    // Not awaited: mutateAsync would wait for every list to load again, and the notice with
    // "Rückgängig" and `z` (undo.ts) would come only after it.
    onSettled: (_data, _error, { accountId, from, to }) => {
      void queryClient.invalidateQueries({ queryKey: [accountId] });
      // „Frühere Mails im Spam“ an den übrigen Mails des Absenders.
      const junk = findRole(
        queryClient.getQueryData<Mailbox[]>(mailboxesKey(accountId)) ?? [],
        "junk",
      )?.id;
      if (junk && (from === junk || to === junk)) void refreshSenderHistory(queryClient, accountId);
    },
  });
};

/** The mailboxes as loaded, and the archive folder: created on first use, since Stalwart does not set one up. */
const useMailboxLookup = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  const mailboxesOf = (accountId: string) =>
    queryClient.getQueryData<Mailbox[]>(mailboxesKey(accountId)) ?? [];
  const archiveMailboxId = async (accountId: string): Promise<string> => {
    const mailboxes = await queryClient.fetchQuery({
      queryKey: mailboxesKey(accountId),
      queryFn: () => listMailboxes(client, accountId),
    });
    const existing = findRole(mailboxes, "archive");
    if (existing) return existing.id;
    const id = await createMailbox(client, accountId, "Archiv", null, { role: "archive" });
    await queryClient.invalidateQueries({ queryKey: mailboxesKey(accountId) });
    return id;
  };
  return { mailboxesOf, archiveMailboxId };
};

/**
 * Read, flag, categorise, move, archive and delete, with the lists updated before the server
 * answers. Every action names its account, so a selection over several mailboxes can use one hook.
 */
export const useMailActions = () => {
  const client = useClient();
  const copyTo = useCopyTo();
  const keyword = useKeywordMutation();
  const assign = useAssignMutation();
  const move = useMoveMutation();
  const remove = useRemoveMutation();
  const { mailboxesOf, archiveMailboxId } = useMailboxLookup();
  return {
    setSeen: (accountId: string, ids: string[], seen: boolean) =>
      keyword.mutateAsync({ accountId, ids, keyword: "$seen", on: seen }),
    setFlagged: (accountId: string, ids: string[], flagged: boolean) =>
      keyword.mutateAsync({ accountId, ids, keyword: "$flagged", on: flagged }),
    /** Who takes care of the mail in a shared mailbox, and whether it is done. */
    assign: (accountId: string, id: string, next: Assignment) =>
      assign.mutateAsync({ accountId, id, next }),
    /** A category (its keyword) on or off. */
    setCategory: (accountId: string, ids: string[], category: string, on: boolean) =>
      keyword.mutateAsync({ accountId, ids, keyword: category, on }),
    /** Was `moveTo` mit diesem Ziel verlöre; im selben Postfach bleiben Notizen und Zuweisung. */
    lossOnMove: async (accountId: string, ids: string[], target: MoveTarget) =>
      target.accountId === accountId ? null : loadMoveLoss(client, { accountId, ids }, target),
    /**
     * Into a folder of this or of another mailbox (`target.accountId`). Within the mailbox it
     * answers with the move, for "Rückgängig"; a copy into another mailbox has new ids, no way back.
     * Ask about `lossOnMove` first (features/mail/move-mails.ts).
     */
    moveTo: async (
      accountId: string,
      emails: EmailSummary[],
      from: string,
      target: MoveTarget,
    ): Promise<MailMove | undefined> => {
      const ids = emails.map((email) => email.id);
      if (target.accountId === accountId)
        return move.mutateAsync({ accountId, ids, from, to: target.mailboxId });
      await copyTo.mutateAsync({ accountId, emails, target });
      return undefined;
    },
    /**
     * Takes a move back: the mails still where it put them return to their folder
     * (src/lib/undo-move.ts); the others were moved on or deleted since and stay.
     */
    undoMove: async (done: MailMove) => {
      const back = stillMoved(done, await getWhereabouts(client, done.accountId, done.ids));
      const way = reverseMove(back);
      // Auch zurück ins Archiv hakt nichts ab: Umgedreht wird nur, was die Verschiebung schrieb.
      if (!way.ids.length) return;
      const { refused } = await move.mutateAsync({ ...way, assignments: way.assignments ?? {} });
      if (refused) throw new Error(m.mail_moved_partly(refused));
    },
    /** `keepAssigned`: Was mir zugewiesen ist, bleibt offen, etwa weil daraus eine Aufgabe wurde. */
    archive: async (
      accountId: string,
      ids: string[],
      from: string,
      { keepAssigned = false }: ArchiveOptions = {},
    ) => {
      const to = await archiveMailboxId(accountId);
      return move.mutateAsync({
        accountId,
        ids,
        from,
        to,
        ...(keepAssigned && { assignments: {} }),
      });
    },
    /** Into the archive and read, in one step (read receipts filed away). */
    archiveRead: async (accountId: string, ids: string[], from: string) =>
      move.mutateAsync({
        accountId,
        ids,
        from,
        to: await archiveMailboxId(accountId),
        keywords: { $seen: true },
      }),
    /** Into Spam, and out of it into the inbox; the spam filter learns from both. */
    markSpam: async (accountId: string, ids: string[], from: string, spam: boolean) => {
      const to = findRole(mailboxesOf(accountId), spam ? "junk" : "inbox");
      if (!to) throw new Error(spam ? "Kein Spam-Ordner" : "Kein Posteingang");
      return move.mutateAsync({
        accountId,
        ids,
        from,
        to: to.id,
        keywords: spam ? JUNK_KEYWORDS.spam : JUNK_KEYWORDS.notSpam,
      });
    },
    /**
     * Moves to the trash (answering with the move); in the trash it deletes for good. Aus „Geplant“
     * stoppt es den Versand gleich mit; „Rückgängig“ bringt die Mail dann zu den Entwürfen.
     */
    remove: (accountId: string, ids: string[], from: string) =>
      remove.mutateAsync({ accountId, ids, from }),
  };
};

export type MailActions = ReturnType<typeof useMailActions>;

/** The actions for one mailbox, as the reading pane uses them. */
export const useEmailActions = (accountId: string) => {
  const actions = useMailActions();
  return {
    setSeen: (ids: string[], seen: boolean) => actions.setSeen(accountId, ids, seen),
    setFlagged: (ids: string[], flagged: boolean) => actions.setFlagged(accountId, ids, flagged),
    setCategory: (ids: string[], category: string, on: boolean) =>
      actions.setCategory(accountId, ids, category, on),
    assign: (id: string, next: Assignment) => actions.assign(accountId, id, next),
    archive: (ids: string[], from: string, options?: ArchiveOptions) =>
      actions.archive(accountId, ids, from, options),
    markSpam: (ids: string[], from: string, spam: boolean) =>
      actions.markSpam(accountId, ids, from, spam),
    remove: (ids: string[], from: string) => actions.remove(accountId, ids, from),
  };
};
