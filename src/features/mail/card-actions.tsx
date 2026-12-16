/**
 * The actions on one card of a conversation (mail-card.tsx), for that mail alone: answer it, answer
 * all, forward it, and under "Mehr" mark it unread or delete it. What goes for the whole
 * conversation stands in its head (conversation-view.tsx) and in the toolbar.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronUp, Ellipsis, Forward, Reply, ReplyAll } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { mailboxRights } from "@/lib/mailboxes";
import { useEmailActions } from "@/mail-core/actions";
import { m } from "@/paraglide/messages";
import type { ComposeMode } from "./message-more-menu";
import { useCloseMail } from "./message-toolbar-actions";
import { useOfferUndo } from "./undo";

const ComposeLink = ({
  id,
  mode,
  label,
  icon,
  wideOnly = false,
}: {
  id: string;
  mode: ComposeMode;
  label: string;
  icon: ReactNode;
  /** On a phone in the menu instead, so the sender keeps room. */
  wideOnly?: boolean;
}) => (
  <Button
    asChild
    variant="ghost"
    size="iconSm"
    title={label}
    className={wideOnly ? "hidden sm:inline-flex" : undefined}
  >
    <Link to="." search={(prev) => ({ ...prev, email: id, compose: mode })} aria-label={label}>
      {icon}
    </Link>
  </Button>
);

/**
 * "Mehr": this one mail unread again, or into the trash (with undo); on a phone also answer all and
 * forward, which stand beside it on wider screens.
 */
const CardMenu = ({
  accountId,
  mailbox,
  mail,
  selected,
}: {
  accountId: string;
  mailbox: Mailbox;
  mail: EmailSummary;
  selected: boolean;
}) => {
  const actions = useEmailActions(accountId);
  const offerUndo = useOfferUndo();
  const close = useCloseMail();
  const navigate = useNavigate();
  const { canRemove, canMarkSeen } = mailboxRights(mailbox);
  const compose = (mode: ComposeMode) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, email: mail.id, compose: mode }) });
  const remove = async () => {
    // The mail being read goes away: back to the list, as the toolbar does.
    if (selected) await close();
    offerUndo(m.mail_trashed(), [await actions.remove([mail.id], mailbox.id)]);
  };
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size="iconSm"
          aria-label={m.mail_card_more()}
          title={m.mail_card_more()}
        >
          <Ellipsis size={16} />
        </Button>
      </MenuTrigger>
      <MenuContent>
        <MenuItem className="sm:hidden" onSelect={() => compose("replyAll")}>
          {m.mail_reply_all()}
        </MenuItem>
        <MenuItem className="sm:hidden" onSelect={() => compose("forward")}>
          {m.mail_forward()}
        </MenuItem>
        {canMarkSeen ? (
          <MenuItem onSelect={() => void actions.setSeen([mail.id], false)}>
            {m.mail_mark_unread()}
          </MenuItem>
        ) : null}
        {canRemove ? (
          <MenuItem className="text-danger" onSelect={() => void remove()}>
            {m.mail_card_delete()}
          </MenuItem>
        ) : null}
      </MenuContent>
    </MenuRoot>
  );
};

export const CardActions = ({
  accountId,
  mailbox,
  mail,
  selected,
  onCollapse,
}: {
  accountId: string;
  mailbox: Mailbox;
  mail: EmailSummary;
  selected: boolean;
  onCollapse: () => void;
}) => (
  <div className="flex shrink-0 items-center gap-0.5">
    <ComposeLink id={mail.id} mode="reply" label={m.mail_reply()} icon={<Reply size={16} />} />
    <ComposeLink
      id={mail.id}
      mode="replyAll"
      label={m.mail_reply_all()}
      icon={<ReplyAll size={16} />}
      wideOnly
    />
    <ComposeLink
      id={mail.id}
      mode="forward"
      label={m.mail_forward()}
      icon={<Forward size={16} />}
      wideOnly
    />
    <CardMenu accountId={accountId} mailbox={mailbox} mail={mail} selected={selected} />
    <Button
      variant="ghost"
      size="iconSm"
      aria-label={m.mail_card_collapse()}
      aria-expanded={true}
      title={m.mail_card_collapse()}
      onClick={onCollapse}
      className="hidden sm:inline-flex"
    >
      <ChevronUp size={16} />
    </Button>
  </div>
);
