/**
 * „Verschieben nach …“, aus der Mail, aus der Auswahl und beim Ziehen: Gingen dabei interne Notizen
 * oder die Zuweisung verloren (lib/move-loss.ts), fragt es vorher.
 */
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import type { EmailSummary } from "@/jmap/types";
import type { MoveLoss } from "@/lib/move-loss";
import { useMailActions } from "@/mail-core/actions";
import { m } from "@/paraglide/messages";
import { useMovedNotice } from "./moved-notice";
import { useMailAccounts } from "./queries";
import { useSayMove } from "./undo";

type Mails = { accountId: string; emails: EmailSummary[]; from: string };
type Target = { accountId: string; mailbox: { id: string }; label: string };

const questionOf = ({ notes, assignment }: MoveLoss): string => {
  if (notes && assignment) return m.mail_move_without_both();
  return notes ? m.mail_move_without_notes() : m.mail_move_without_assignment();
};

const countOf = ({ count, total }: MoveLoss): string =>
  count === 1 ? m.mail_move_loss_count_one({ total }) : m.mail_move_loss_count({ count, total });

const textOf = (loss: MoveLoss, mailbox: string): string =>
  [m.mail_move_loss_hint({ mailbox }), ...(loss.total > 1 ? [countOf(loss)] : [])].join(" ");

/**
 * Mails, die gerade verschoben werden, über alle Wege hinweg: Bis der Server geantwortet hat, steht
 * die Mail noch da, und ein zweites Verschieben legte eine zweite Kopie an.
 */
const moving = new Set<string>();

/** `leave` räumt die Ansicht (Mail zu, Auswahl weg), erst wenn feststeht, dass verschoben wird. */
export const useMoveMails = () => {
  const { lossOnMove, moveTo } = useMailActions();
  const confirm = useConfirm();
  const toast = useToast();
  const accounts = useMailAccounts();
  const movedNotice = useMovedNotice();
  const sayMove = useSayMove();

  const mayMove = async ({ accountId, emails }: Mails, target: Target): Promise<boolean> => {
    const ids = emails.map((email) => email.id);
    const where = { accountId: target.accountId, mailboxId: target.mailbox.id };
    const loss = await lossOnMove(accountId, ids, where);
    if (!loss) return true;
    const account = accounts.find((candidate) => candidate.id === target.accountId);
    return confirm({
      title: questionOf(loss),
      text: textOf(loss, account?.name ?? ""),
      action: m.mail_move_anyway(),
      destructive: true,
    });
  };

  return async (mails: Mails, target: Target, leave: () => unknown): Promise<void> => {
    const keys = mails.emails.map(({ id }) => `${mails.accountId}/${id}`);
    if (keys.some((key) => moving.has(key))) return;
    for (const key of keys) moving.add(key);
    try {
      if (!(await mayMove(mails, target))) return;
      await leave();
      const { accountId, emails, from } = mails;
      const where = { accountId: target.accountId, mailboxId: target.mailbox.id };
      const move = await moveTo(accountId, emails, from, where);
      sayMove(movedNotice(accountId, target.accountId, target.label), move);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    } finally {
      for (const key of keys) moving.delete(key);
    }
  };
};
