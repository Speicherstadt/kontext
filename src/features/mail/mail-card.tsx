/**
 * One mail of a conversation as a card (conversation-view.tsx). Open it shows what the reading pane
 * shows of one mail: sender, notes, body, attachments; with its own actions and the marks
 * "Zuletzt erhalten", "Zuletzt gesendet" and "Antwort auf …". Closed, one line, loading nothing.
 */
import { CornerUpLeft, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { personOf } from "@/lib/conversation";
import type { ConversationCard } from "@/lib/conversation-cards";
import { displayName, listDate } from "@/lib/format";
import { encryptedPreview } from "@/lib/pgp-mail";
import { useOpenedPreview } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { CardActions } from "./card-actions";
import { listedAttachments, MailContent, MailNotices, SenderLine, useMarkRead } from "./mail-parts";
import { MessageDetails } from "./message-details";
import { useEmail, useMailboxes } from "./queries";

export type CardProps = {
  accountId: string;
  /** The folder being read; a card of another one (Sent) acts in its own. */
  mailbox: Mailbox;
  card: ConversationCard<EmailSummary>;
  open: boolean;
  /** The mail chosen in the list. */
  selected: boolean;
  onToggle: () => void;
  onJump: (id: string) => void;
};

/** Where the card's mail lies: the folder being read if it lies there, else the first of its own. */
const useCardMailbox = (accountId: string, mailbox: Mailbox, mail: EmailSummary): Mailbox => {
  const { data: mailboxes = [] } = useMailboxes(accountId);
  if (mail.mailboxIds[mailbox.id]) return mailbox;
  return mailboxes.find((candidate) => mail.mailboxIds[candidate.id]) ?? mailbox;
};

export const cardElementId = (id: string) => `mail-card-${id}`;

const Mark = ({ tone, children }: { tone: "received" | "sent"; children: string }) => (
  <span
    className={cn(
      "shrink-0 rounded px-1.5 text-[11px] font-medium",
      tone === "received" ? "bg-accent/10 text-accent-ink" : "bg-ok/10 text-ok",
    )}
  >
    {children}
  </span>
);

const Marks = ({ card }: { card: ConversationCard<EmailSummary> }) => (
  <>
    {card.latestReceived ? <Mark tone="received">{m.mail_card_latest_received()}</Mark> : null}
    {card.latestSent ? <Mark tone="sent">{m.mail_card_latest_sent()}</Mark> : null}
  </>
);

/** Closed: picture, name, marks, the start of the text and the date, as one button. */
const ClosedCard = ({ card, onToggle }: Pick<CardProps, "card" | "onToggle">) => {
  const name = personOf(displayName(card.mail.from?.[0]));
  // An encrypted one: its text where it was opened here, else only that it is encrypted.
  const encrypted = encryptedPreview(card.mail.preview, card.mail["header:Content-Type"]);
  const opened = useOpenedPreview(card.mail.id);
  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={onToggle}
      className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-hover"
    >
      <Avatar name={name} size={24} />
      <span className="shrink-0 font-medium">{name}</span>
      <Marks card={card} />
      {encrypted ? (
        <LockKeyhole size={12} className="shrink-0 text-accent" aria-label={m.pgp_encrypted()} />
      ) : null}
      <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
        {encrypted ? (opened ?? m.pgp_encrypted()) : card.mail.preview}
      </span>
      <span className="shrink-0 font-mono text-[12px] text-muted">
        {listDate(card.mail.receivedAt, new Date())}
      </span>
    </button>
  );
};

/** "Antwort auf Jonas Weber, 04.12. – nicht auf die Mail davor", leading to that card. */
const AnswersLine = ({
  answers,
  onJump,
}: {
  answers: EmailSummary;
  onJump: CardProps["onJump"];
}) => (
  <button
    type="button"
    onClick={() => onJump(answers.id)}
    className="flex items-center gap-1.5 self-start rounded-md border border-border px-2 py-0.5 text-left text-[12px] text-muted hover:bg-hover hover:text-fg"
  >
    <CornerUpLeft size={12} aria-hidden="true" className="shrink-0" />
    {m.mail_card_answers({
      name: personOf(displayName(answers.from?.[0])),
      date: listDate(answers.receivedAt, new Date()),
    })}
  </button>
);

const OpenCard = ({ accountId, mailbox, card, selected, onToggle, onJump }: CardProps) => {
  const { data: email } = useEmail(accountId, card.mail.id);
  const cardMailbox = useCardMailbox(accountId, mailbox, card.mail);
  const [showDetails, setShowDetails] = useState(false);
  // Open, it is read: like opening the mail alone.
  useMarkRead(accountId, cardMailbox, email);
  if (!email) return <p className="m-0 px-4 py-3 text-[14px] text-muted">{m.common_loading()}</p>;
  const view = { accountId, mailbox: cardMailbox, email };
  const attachments = listedAttachments(email);
  return (
    <div className="flex flex-col gap-3 px-4 pt-3.5 pb-4">
      <header>
        <SenderLine
          {...view}
          showDetails={showDetails}
          toggleDetails={() => setShowDetails(!showDetails)}
          marks={<Marks card={card} />}
          actions={
            <CardActions
              accountId={accountId}
              mailbox={cardMailbox}
              mail={card.mail}
              selected={selected}
              onCollapse={onToggle}
            />
          }
        />
      </header>
      {card.answers ? <AnswersLine answers={card.answers} onJump={onJump} /> : null}
      <MailNotices {...view} />
      {showDetails ? <MessageDetails email={email} attachments={attachments} /> : null}
      <MailContent accountId={accountId} email={email} attachments={attachments} />
    </div>
  );
};

export const MailCard = (props: CardProps) => (
  <li
    id={cardElementId(props.card.mail.id)}
    aria-current={props.selected ? "true" : undefined}
    // Below the conversation's head, which stays at the top, when a card is scrolled to.
    className={cn(
      "scroll-mt-44 overflow-hidden rounded-xl border bg-bg",
      props.selected ? "border-fg/30" : "border-border",
    )}
  >
    {props.open ? <OpenCard {...props} /> : <ClosedCard {...props} />}
  </li>
);
