/** What the selection bar does with the picked mails, per mailbox they are in (selection-bar.tsx). */
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { correspondent } from "@/lib/correspondent";
import { groupBy } from "@/lib/group-by";
import { moveTargets } from "@/lib/move-targets";
import {
  anyScheduled,
  groupsOf,
  marksFlagged,
  marksRead,
  type OpenFolder,
  type Picked,
  singleAccount,
  snoozeInBar,
  snoozeTargets,
} from "@/lib/selection";
import { mailLink, plainSubject } from "@/lib/tasks";
import type { MailMove } from "@/lib/undo-move";
import { useMailActions } from "@/mail-core/actions";
import { m } from "@/paraglide/messages";
import type { TaskStart } from "../tasks/task-dialog";
import { useMoveMails } from "./move-mails";
import { useAllMailboxes, useMailAccounts } from "./queries";
import { useOfferUndo } from "./undo";

type Input = {
  picked: Picked[];
  folderId?: string;
  /** Für die Leiste: wo sie steht, aus der Adresse. Dann hängen ihre Knöpfe am Ordner, nicht an der Auswahl. */
  place?: { accountId?: string; mailboxId?: string };
  inJunk: boolean;
  onClear: () => void;
};

/** Runs for every group; a refusal (e.g. a mailbox only to read) is said once. */
const useRunAll = (onClear: () => void) => {
  const toast = useToast();
  const offerUndo = useOfferUndo();
  const run = async <T>(action: () => Promise<T>[], clear: boolean) => {
    if (clear) onClear();
    const results = await Promise.allSettled(action());
    const failed = results.find((result) => result.status === "rejected");
    if (failed)
      toast.show(
        m.common_error({ message: String(failed.reason?.message ?? failed.reason) }),
        "error",
      );
    return results;
  };
  /** Moves the mails go through, then offers to take back what did move. */
  const runMoves = async (action: () => Promise<MailMove | undefined>[], text: string) => {
    const results = await run(action, true);
    offerUndo(
      text,
      results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    );
  };
  return { run, runMoves };
};

/** Forwarding as files and making tasks: the picked mails taken elsewhere. */
const useTakeElsewhere = (picked: Picked[], onClear: () => void) => {
  const navigate = useNavigate();
  const accounts = useMailAccounts();
  const [tasks, setTasks] = useState<TaskStart[] | null>(null);
  /** All picked mails as .eml files in one new mail; the composer sends from their account. */
  const forwardAsFiles = (account: string) => {
    const emails = picked.map((entry) => entry.email.id).join(",");
    onClear();
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, compose: "forwardEml", emails, email: undefined, account }),
    });
  };
  const names = accounts.map((candidate) => candidate.name);
  /** One task per picked mail, linked to it and to its sender's card. */
  const taskStarts = (): TaskStart[] =>
    picked.map(({ accountId: account, email }) => ({
      title: plainSubject(email.subject ?? ""),
      accountId: account,
      link: mailLink(account, email),
      person: correspondent(email, names)?.email,
    }));
  const makeTasks = () => setTasks(taskStarts());
  return { tasks, setTasks, forwardAsFiles, taskStarts, makeTasks };
};

/** Verschiebt die Auswahl; kam während der Nachfrage am Server noch etwas dazu, bleibt sie stehen. */
const useMoveSelected = (picked: Picked[], onClear: () => void) => {
  const moveMails = useMoveMails();
  const now = useRef(picked);
  now.current = picked;
  return (mails: Parameters<typeof moveMails>[0], target: Parameters<typeof moveMails>[1]) => {
    const moved = new Set(mails.emails.map((email) => email.id));
    const clear = () => {
      if (now.current.every(({ email }) => moved.has(email.id))) onClear();
    };
    return moveMails(mails, target, clear);
  };
};

type Mailboxes = ReturnType<typeof useAllMailboxes>;

/** Der Ordner der Leiste; ein Sammelordner heißt in der Adresse wie seine Rolle (`/mail/all/sent`). */
const openFolder = ({ folderId, place }: Input, mailboxes: Mailboxes): OpenFolder | undefined => {
  if (!place) return undefined;
  if (!folderId) return { role: place.mailboxId ?? null };
  return mailboxes[place.accountId ?? ""]?.find((mailbox) => mailbox.id === folderId);
};

export const useSelectionActions = (input: Input) => {
  const { picked, folderId, inJunk, onClear } = input;
  const actions = useMailActions();
  const accounts = useMailAccounts();
  const mailboxes = useAllMailboxes();
  const moveSelected = useMoveSelected(picked, onClear);
  const { run, runMoves } = useRunAll(onClear);
  const groups = groupsOf(picked, folderId);
  const accountId = singleAccount(picked);
  const read = marksRead(picked);
  const flag = marksFlagged(picked);
  const byAccount = [...groupBy(picked, (entry) => entry.accountId)].map(([id, own]) => ({
    id,
    ids: own.map((entry) => entry.email.id),
  }));
  const ofGroups =
    <T>(each: (accountId: string, ids: string[], from: string) => Promise<T>) =>
    () =>
      groups.map((g) =>
        each(
          g.accountId,
          g.emails.map((e) => e.id),
          g.from,
        ),
      );
  const folder = openFolder(input, mailboxes);
  const scheduled = folder?.role === "scheduled" || anyScheduled(groups, mailboxes);
  const archive = (keepAssigned = false) =>
    runMoves(
      ofGroups((account, ids, from) => actions.archive(account, ids, from, { keepAssigned })),
      m.mail_archived(),
    );
  const targets =
    accountId && groups.length === 1 && !scheduled
      ? moveTargets(accounts, mailboxes, { accountId, mailboxId: groups[0]!.from })
      : [];
  const spamText = inJunk ? m.mail_spam_unmarked() : m.mail_spam_marked();
  return {
    ...useTakeElsewhere(picked, onClear),
    accountId,
    read,
    flag,
    targets,
    toSnooze: snoozeInBar(snoozeTargets(groups, mailboxes), folder),
    // Aus „Geplant“ heraus nur löschen, das stoppt den Versand (mail-core/actions.ts).
    archive: scheduled ? undefined : () => void archive(),
    remove: () => void runMoves(ofGroups(actions.remove), m.mail_trashed()),
    toggleSpam: scheduled
      ? undefined
      : () =>
          void runMoves(
            ofGroups((account, ids, from) => actions.markSpam(account, ids, from, !inJunk)),
            spamText,
          ),
    markRead: () => void run(() => byAccount.map((a) => actions.setSeen(a.id, a.ids, read)), false),
    markFlag: () =>
      void run(() => byAccount.map((a) => actions.setFlagged(a.id, a.ids, flag)), false),
    setCategory: (account: string, keyword: string, on: boolean) =>
      void run(
        () => [
          actions.setCategory(
            account,
            picked.map((entry) => entry.email.id),
            keyword,
            on,
          ),
        ],
        false,
      ),
    moveTo: (target: { accountId: string; mailbox: { id: string }; label: string }) =>
      void moveSelected(groups[0]!, target),
    /** Nach dem Anlegen einer Aufgabe: Getan ist die Arbeit erst mit ihr. */
    archiveForTask: folderId && !scheduled ? () => archive(true) : undefined,
  };
};

export type SelectionActions = ReturnType<typeof useSelectionActions>;
