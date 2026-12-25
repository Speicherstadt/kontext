/**
 * Welche Mails eines gemeinsamen Postfachs zu lange offen sind (lib/overdue.ts): das Zeichen in der
 * Liste und der Satz über der Mail. Der Server erinnert nach derselben Regel (server/overdue).
 */
import { Hourglass } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import type { EmailSummary } from "@/jmap/types";
import { findRole } from "@/lib/mailboxes";
import { deadlineOf, overdueBefore } from "@/lib/open-deadline";
import { overdueIn } from "@/lib/overdue";
import { useOpenDeadlines } from "@/mail-core/open-deadlines";
import { m } from "@/paraglide/messages";
import { useConversation } from "./conversation";
import { useAllMailboxes } from "./queries";

/**
 * Die Frist in Arbeitstagen, wenn eine der Mails einer Unterhaltung sie überschritten hat, sonst 0;
 * mit `only`, wenn es diese ist.
 */
export const useOverdueDays = () => {
  const deadlines = useOpenDeadlines();
  const mailboxes = useAllMailboxes();
  const now = new Date();
  return (accountId: string, mails: EmailSummary[], only?: EmailSummary): number => {
    const days = deadlineOf(deadlines, accountId);
    if (!days) return 0;
    const list = mailboxes[accountId] ?? [];
    const folders = { inbox: findRole(list, "inbox")?.id, sent: findRole(list, "sent")?.id };
    const found = overdueIn(mails, folders, overdueBefore(now, days));
    return found.some((mail) => !only || mail.id === only.id) ? days : 0;
  };
};

const overdueText = (days: number) =>
  days === 1 ? m.mail_overdue_one() : m.mail_overdue({ count: days });

/** In der Liste: zu lange offen. */
export const OverdueMark = ({ days }: { days: number }) => (
  <Tooltip label={overdueText(days)}>
    <span className="inline-flex h-[18px] shrink-0 items-center text-warn">
      <Hourglass size={12} aria-hidden="true" />
      <span className="sr-only">{overdueText(days)}</span>
    </span>
  </Tooltip>
);

/** Über der Mail, auch wenn es eine andere ihrer Unterhaltung ist. */
export const OverdueNote = ({ accountId, email }: { accountId: string; email: EmailSummary }) => {
  const { earlier, later } = useConversation(accountId, email);
  const days = useOverdueDays()(accountId, [...earlier, email, ...later]);
  return days ? (
    <p className="m-0 inline-flex items-center gap-1 self-start rounded-full bg-warn/10 px-2 py-0.5 text-[12px] font-medium text-warn">
      <Hourglass size={14} aria-hidden="true" />
      {overdueText(days)}
    </p>
  ) : null;
};
