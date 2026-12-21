/**
 * Die Aktionen einer Karte (mail-card.tsx), nur für ihre Mail: antworten, allen antworten,
 * weiterleiten, und unter „Mehr“ als ungelesen markieren oder löschen. Was für die ganze
 * Unterhaltung gilt, steht in ihrem Kopf (conversation-view.tsx) und in der Werkzeugleiste.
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

/** Am Handy 44 px zum Tippen (DESIGN.md, `iconLg`), daneben 32 px wie die übrigen Kartenknöpfe. */
const TAP = { size: "iconLg", className: "sm:size-8" } as const;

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
  /** Am Handy stattdessen im Menü, damit der Absender Platz behält. */
  wideOnly?: boolean;
}) => (
  <Button
    asChild
    variant="ghost"
    // Die nur breit sichtbaren brauchen keine Handy-Größe.
    size={wideOnly ? "iconSm" : TAP.size}
    title={label}
    className={wideOnly ? "hidden sm:inline-flex" : TAP.className}
  >
    <Link to="." search={(prev) => ({ ...prev, source: id, compose: mode })} aria-label={label}>
      {icon}
    </Link>
  </Button>
);

/**
 * „Mehr“: diese eine Mail wieder ungelesen oder in den Papierkorb (mit Rückgängig); am Handy auch
 * „Allen antworten“ und „Weiterleiten“, die auf breiteren Bildschirmen daneben stehen.
 */
type MenuProps = {
  accountId: string;
  mailbox: Mailbox;
  mail: EmailSummary;
  /** Die Kopien der Mail in anderen Ordnern: ungelesen und gelöscht mit ihr. */
  copies: EmailSummary[];
  selected: boolean;
  onCollapse: () => void;
};

const CardMenu = ({ accountId, mailbox, mail, copies, selected, onCollapse }: MenuProps) => {
  const actions = useEmailActions(accountId);
  const offerUndo = useOfferUndo();
  const close = useCloseMail();
  const navigate = useNavigate();
  const { canRemove, canMarkSeen } = mailboxRights(mailbox);
  const compose = (mode: ComposeMode) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, source: mail.id, compose: mode }) });
  const remove = async () => {
    // Die gelesene Mail geht weg: zurück zur Liste, wie in der Werkzeugleiste.
    if (selected) await close();
    // Jede Kopie aus ihrem Ordner, sonst stünde danach die nächste als Karte da.
    const each = [
      { ids: [mail.id], from: mailbox.id },
      ...copies.map((copy) => ({ ids: [copy.id], from: Object.keys(copy.mailboxIds)[0] ?? "" })),
    ];
    offerUndo(
      m.mail_trashed(),
      await Promise.all(each.map(({ ids, from }) => actions.remove(ids, from))),
    );
  };
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size={TAP.size}
          className={TAP.className}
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
        <MenuItem className="sm:hidden" onSelect={onCollapse}>
          {m.mail_card_collapse()}
        </MenuItem>
        {canMarkSeen ? (
          <MenuItem
            onSelect={() =>
              void actions.setSeen([mail.id, ...copies.map((copy) => copy.id)], false)
            }
          >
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
  copies,
  selected,
  onCollapse,
}: MenuProps) => (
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
    <CardMenu
      accountId={accountId}
      mailbox={mailbox}
      mail={mail}
      copies={copies}
      selected={selected}
      onCollapse={onCollapse}
    />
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
