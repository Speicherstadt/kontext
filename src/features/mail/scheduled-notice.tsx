/**
 * In a mail that waits to go out: when – or, past that, that it is on its way or waits for the
 * receiving server – and "Nicht senden" to get it back. Whoever may only open the mailbox reads the
 * time without the button and why: Stalwart lets only members stop a mail.
 */
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/features/notifications/feed";
import { heldState } from "@/jmap/submissions";
import type { EmailSummary } from "@/jmap/types";
import { copyOrigin } from "@/lib/copy-mark";
import { lastingId, mailKey } from "@/lib/mail-id";
import { findRole } from "@/lib/mailboxes";
import { sendTimeLabel } from "@/lib/schedule";
import { m } from "@/paraglide/messages";
import { useSendTimes } from "../scheduled/queries";
import { useHeldMails, useHeldRefused, useMailboxes } from "./queries";
import { useTakeBack } from "./take-back";

type Props = { accountId: string; email: Pick<EmailSummary, "id" | "mailboxIds" | "keywords"> };

export const ScheduledNotice = ({ accountId, email }: Props) => {
  const held = useHeldMails(accountId).find(
    (mail) => lastingId(mail.emailId) === lastingId(email.id),
  );
  const { data: mailboxes = [] } = useMailboxes(accountId);
  const drafts = findRole(mailboxes, "drafts");
  // Nur im Ordner „Geplant“: Eine zurückgeholte Mail hat ihre alte Zeit noch, bis sie verfällt.
  const waits = Boolean(email.mailboxIds[findRole(mailboxes, "scheduled")?.id ?? ""]);
  const known = useSendTimes(waits ? [accountId] : []).get(mailKey(accountId, email.id));
  const refused = useHeldRefused(accountId);
  const takeBack = useTakeBack();
  const now = useNow();
  const sendAt = held?.sendAt ?? known;
  if (!sendAt) return null;
  const state = heldState({ sendAt, delay: held?.delay }, now);
  // Ohne „Nicht senden“: warum, und wo es geht.
  const reason = held
    ? undefined
    : copyOrigin(email.keywords)
      ? m.mail_scheduled_copy()
      : refused
        ? m.mail_scheduled_members()
        : undefined;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warn/40 bg-warn/5 px-3 py-2 text-[14px]">
      <CalendarClock size={16} className="shrink-0 text-warn" aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span>
          {state === "scheduled"
            ? m.mail_scheduled_notice({ when: sendTimeLabel(new Date(sendAt)) })
            : state === "delayed"
              ? m.mail_delivery_delayed()
              : m.mail_delivery_sending()}
        </span>
        {state === "delayed" ? (
          <span className="break-words text-[12px] text-muted">{held?.delay}</span>
        ) : null}
        {reason ? <span className="text-[12px] text-muted">{reason}</span> : null}
      </span>
      {held && drafts ? (
        <Button size="sm" onClick={() => void takeBack(accountId, held, drafts.id, email.id)}>
          {m.mail_unsend()}
        </Button>
      ) : null}
    </div>
  );
};
