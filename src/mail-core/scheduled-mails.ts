/**
 * Mails löschen und verschieben, wenn eine davon in „Geplant“ auf ihren Versand wartet: Verschoben
 * ginge sie trotzdem raus, darum führt von dort nur das Löschen weg, und das stoppt den Versand
 * gleich mit (jmap/scheduled.ts). Es zählt, wo die Mail wirklich liegt, nicht, in welchem Ordner man sie
 * geöffnet hat: In einer Unterhaltung steht sie auch neben Mails aus dem Posteingang.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useMe } from "@/directory/queries";
import { destroyEmails, getWhereabouts, listMailboxes, moveWhatGoes } from "@/jmap/mail";
import { movePatch } from "@/jmap/mail-change";
import { stopSending } from "@/jmap/scheduled";
import { removeSentCopies } from "@/jmap/sent-copy";
import type { Mailbox } from "@/jmap/types";
import { findRole } from "@/lib/mailboxes";
import type { MailMove } from "@/lib/undo-move";
import { mailboxesKey, patchCachedEmails } from "@/mail-core/accounts";
import { refreshAfterMove } from "@/mail-core/sender-history";
import { m } from "@/paraglide/messages";

type Mails = { accountId: string; ids: string[] };

/** Welche der Mails in „Geplant“ liegen, mit den Ordnern des Postfachs. */
export const useWaiting = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  const waitingOf = async ({ accountId, ids }: Mails) => {
    const query = {
      queryKey: mailboxesKey(accountId),
      queryFn: () => listMailboxes(client, accountId),
    };
    const [known, mails] = await Promise.all([
      queryClient.ensureQueryData(query),
      getWhereabouts(client, accountId, ids),
    ]);
    // Ein Ordner, den die App noch nicht kennt, kann das gerade angelegte „Geplant“ sein.
    const isKnown = (id: string) => known.some((box) => box.id === id);
    const mailboxes = mails.every((mail) => Object.keys(mail.mailboxIds).every(isKnown))
      ? known
      : await queryClient.fetchQuery({ ...query, staleTime: 0 });
    const scheduledId = findRole(mailboxes, "scheduled")?.id;
    const waiting = scheduledId ? mails.filter((mail) => mail.mailboxIds[scheduledId]) : [];
    return { mailboxes, mails, scheduledId, waiting: waiting.map((mail) => mail.id) };
  };
  /** Wirft, wenn etwas davon noch wartet; sonst die Mails, wo sie jetzt liegen, und die Ordner. */
  const assertMovable = async (accountId: string, ids: string[]) => {
    const { waiting, mailboxes, mails } = await waitingOf({ accountId, ids });
    if (waiting.length) throw new Error(m.mail_scheduled_stays());
    return { mailboxes, mails };
  };
  return { waitingOf, assertMovable };
};

/** In den Papierkorb; ohne einen, oder schon darin, endgültig. */
const useToTrash = () => {
  const client = useClient();
  return async (
    { accountId, ids }: Mails,
    from: string,
    mailboxes: Mailbox[],
  ): Promise<MailMove | undefined> => {
    const trash = findRole(mailboxes, "trash");
    if (!trash || trash.id === from) {
      await destroyEmails(client, accountId, ids);
      return undefined;
    }
    return moveWhatGoes(client, { accountId, ids, from, to: trash.id });
  };
};

/**
 * Löscht geplante Mails, mit der eigenen Kopie: Der Server stoppt den Versand und legt sie im selben
 * Aufruf in den Papierkorb, damit keine gestoppt in „Geplant“ liegen bleibt.
 */
const useRemoveWaiting = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  const toTrash = useToTrash();
  const me = useMe();
  const removeCopies = async (accountId: string, ids: string[]) => {
    if (accountId === me) return;
    for (const emailId of ids)
      await removeSentCopies(client, { fromAccountId: accountId, emailId, accountId: me }).catch(
        (error) => console.warn("Kopie", error),
      );
    void queryClient.invalidateQueries({ queryKey: [me] });
  };
  return async ({ accountId, ids }: Mails, scheduledId: string, mailboxes: Mailbox[]) => {
    const trash = findRole(mailboxes, "trash");
    const drafts = findRole(mailboxes, "drafts");
    const patch = trash && movePatch(scheduledId, trash.id);
    const { stopped, late, unchanged } = await stopSending(client, accountId, ids, patch);
    const rest = unchanged.length
      ? await toTrash({ accountId, ids: unchanged }, scheduledId, mailboxes)
      : undefined;
    await removeCopies(accountId, stopped);
    // Was schon raus ist, bleibt; der Server bringt es nach „Gesendet“.
    if (late.length) throw new Error(m.mail_unsend_too_late());
    if (rest?.refused) throw new Error(m.mail_moved_partly(rest.refused));
    if (!trash || !drafts || !stopped.length) return undefined;
    const move = { accountId, ids: stopped, from: drafts.id, to: trash.id };
    return { ...move, keywords: { $draft: null }, unsent: true };
  };
};

/** Löscht Mails und antwortet mit der Verschiebung, für „Rückgängig“ (lib/undo-move.ts). */
export const useRemoveMutation = () => {
  const queryClient = useQueryClient();
  const { waitingOf } = useWaiting();
  const toTrash = useToTrash();
  const removeWaiting = useRemoveWaiting();
  return useMutation({
    mutationFn: async ({
      accountId,
      ids,
      from,
    }: Mails & { from: string }): Promise<MailMove | undefined> => {
      const { mailboxes, scheduledId, waiting } = await waitingOf({ accountId, ids });
      const others = ids.filter((id) => !waiting.includes(id));
      const unsent =
        scheduledId && waiting.length
          ? await removeWaiting({ accountId, ids: waiting }, scheduledId, mailboxes)
          : undefined;
      return others.length ? toTrash({ accountId, ids: others }, from, mailboxes) : unsent;
    },
    onMutate: ({ accountId, ids }) => patchCachedEmails(queryClient, accountId, ids, () => null),
    // Nicht abgewartet, wie beim Verschieben (mail-core/actions.ts).
    onSettled: (_data, _error, { accountId, from }) => {
      void queryClient.invalidateQueries({ queryKey: [accountId] });
      refreshAfterMove(queryClient, accountId, [from]);
    },
  });
};
