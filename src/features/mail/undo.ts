/**
 * "Rückgängig" after archiving, deleting into the trash, marking as spam and moving: the notice
 * that follows carries it, and `z` takes back the last one (components/undo.ts). Deleting for good
 * (in Trash or Spam) and moving into another mailbox have no way back.
 */
import { useToast } from "@/components/ui/toast";
import { useUndoNotice } from "@/components/undo";
import type { MailMove } from "@/lib/undo-move";
import { useMailActions } from "@/mail-core/actions";
import { m } from "@/paraglide/messages";

/**
 * Says `text` and offers to take back the moves that were made. Without any (deleted for good,
 * copied into another mailbox) it says nothing, as before. Aus „Geplant“ gelöscht, nennt es den
 * gestoppten Versand, und „Rückgängig“ sagt, dass die Mail nun ein Entwurf ist. Hat das Archivieren
 * eine Zuweisung abgehakt, sagt es das dazu.
 */
export const useOfferUndo = () => {
  const offer = useUndoNotice();
  const toast = useToast();
  const { undoMove } = useMailActions();
  return (text: string, moves: (MailMove | undefined)[]) => {
    const done = moves.filter((move): move is MailMove => Boolean(move));
    if (!done.length) return;
    const unsent = done.some((move) => move.unsent);
    const finished = done.some((move) => move.assignments);
    const said = finished ? m.mail_archived_done() : text;
    offer(unsent ? m.mail_scheduled_trashed() : said, async () => {
      await Promise.all(done.map(undoMove));
      if (unsent) toast.show(m.mail_unsent());
    });
  };
};

/**
 * Sagt eine Verschiebung an: mit „Rückgängig“, wo sie sich zurücknehmen lässt, sonst (in ein
 * anderes Postfach, dort eine Kopie) ohne, damit der Hinweis nie fehlt (#554).
 */
export const useSayMove = () => {
  const toast = useToast();
  const offerUndo = useOfferUndo();
  return (text: string, move: MailMove | undefined) =>
    move ? offerUndo(text, [move]) : toast.show(text);
};
