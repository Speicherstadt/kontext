/**
 * Eine Mail der Unterhaltung als Karte (conversation-view.tsx). Offen zeigt sie, was der
 * Lesebereich von einer Mail zeigt: Absender, Hinweise, Text, Anhänge; mit eigenen Aktionen und den
 * Markierungen „Zuletzt erhalten“, „Zuletzt gesendet“ und „Antwort auf …“. Zu eine Zeile, die
 * nichts lädt.
 */
import { ChevronDown, CornerUpLeft, LockKeyhole } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Bar, Loading } from "@/components/ui/placeholder";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { personOf } from "@/lib/conversation";
import type { ConversationCard } from "@/lib/conversation-cards";
import { dayDate, displayName, listDate } from "@/lib/format";
import { encryptedPreview } from "@/lib/pgp-mail";
import { readingOffline } from "@/lib/reading-offline";
import { useOpenedPreview } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { CardActions } from "./card-actions";
import { useThreadQuery } from "./conversation";
import { listedAttachments, MailContent, MailNotices, SenderLine, useMarkRead } from "./mail-parts";
import { MessageDetails } from "./message-details";
import { useEmail, useMailboxes } from "./queries";
import { useLate } from "./use-next-mail";

export type CardProps = {
  accountId: string;
  /** Der gelesene Ordner; eine Karte aus einem anderen („Gesendet“) handelt in ihrem. */
  mailbox: Mailbox;
  card: ConversationCard<EmailSummary>;
  open: boolean;
  /** Von Hand geöffnet: Der Inhalt blendet ein; was von selbst offen ist, kommt mit der Unterhaltung. */
  byHand: boolean;
  /** Die in der Liste gewählte Mail. */
  selected: boolean;
  onToggle: () => void;
  onJump: (id: string) => void;
  /** Was unter der Karte steht, außerhalb ihres Rahmens (die Antwort an die neueste Mail). */
  after?: ReactNode;
};

/** Wo die Mail der Karte liegt: im gelesenen Ordner, wenn dort, sonst im ersten eigenen. */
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
      // Grün auf grüner Tönung hält hell keine 4,5:1; „gesendet“ daher neutral.
      tone === "received" ? "bg-accent/10 text-accent-ink" : "bg-hover text-fg",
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

/** Zu: Bild, Name, Markierungen, Anfang des Texts und Datum, als ein Knopf. */
const ClosedCard = ({ card, onToggle }: Pick<CardProps, "card" | "onToggle">) => {
  const name = personOf(displayName(card.mail.from?.[0]));
  // Verschlüsselt: ihr Text, wo sie hier schon offen war, sonst nur, dass sie verschlüsselt ist.
  const encrypted = encryptedPreview(card.mail.preview, card.mail["header:Content-Type"]);
  const opened = useOpenedPreview(card.mail.id);
  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={onToggle}
      // Der Ring nach innen: die Karte schneidet ab, was über ihren Rand ragt.
      className="flex w-full items-center gap-2.5 rounded-xl px-4 py-2.5 text-left hover:bg-hover focus-visible:outline-offset-[-2px]"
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
      {/* Zeigt, dass die Zeile aufgeht. */}
      <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted" />
    </button>
  );
};

/** „Antwort auf eine frühere Mail: Jonas Weber, Fr., 04.12.“, führt zu jener Karte. */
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
      date: dayDate(answers.receivedAt),
    })}
  </button>
);

/** Lädt sie noch, bleibt die Zeile stehen; dauert es, zeigen Balken darunter, dass etwas kommt. */
const LoadingCard = (props: Pick<CardProps, "card" | "onToggle">) => (
  <>
    <ClosedCard {...props} />
    {useLate(props.card.mail.id) ? (
      <Loading className="enter-fade px-4 pt-1.5 pb-4">
        <div aria-hidden="true" className="flex flex-col gap-3">
          <Bar className="w-11/12" />
          <Bar className="w-3/5" />
        </div>
      </Loading>
    ) : null}
  </>
);

const OpenCard = (props: CardProps) => {
  const { accountId, mailbox, card, byHand, selected, onToggle, onJump } = props;
  const { data: email, isFetching } = useEmail(accountId, card.mail.id);
  const thread = useThreadQuery(accountId, card.mail.threadId);
  const cardMailbox = useCardMailbox(accountId, mailbox, card.mail);
  const [showDetails, setShowDetails] = useState(false);
  const reading = readingOffline.use();
  // Offen ist sie gelesen, wie eine allein geöffnete Mail.
  useMarkRead(accountId, cardMailbox, email, {
    loading: isFetching,
    copies: card.copies,
    copiesLoading: thread.isFetching,
  });
  if (!email && reading) {
    return <p className="m-0 px-4 py-3 text-[14px] text-muted">{m.offline_mail_missing()}</p>;
  }
  if (!email) return <LoadingCard card={card} onToggle={onToggle} />;
  const view = { accountId, mailbox: cardMailbox, email };
  const attachments = listedAttachments(email);
  return (
    <div className={cn("flex flex-col gap-3 px-4 pt-3.5 pb-4", byHand && "enter-fade")}>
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
              copies={card.copies}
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

export const MailCard = ({ after, ...props }: CardProps) => (
  <li
    id={cardElementId(props.card.mail.id)}
    // Ziel des Sprungs von „Antwort auf …“ (conversation-view.tsx).
    tabIndex={-1}
    aria-current={props.selected ? "true" : undefined}
    // Beim Hinscrollen unter den Kopf der Unterhaltung, der am Desktop oben stehen bleibt.
    className="flex scroll-mt-3 flex-col gap-3 rounded-xl md:scroll-mt-32"
  >
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-bg",
        props.selected ? "border-fg/30" : "border-border",
      )}
    >
      {props.open ? <OpenCard {...props} /> : <ClosedCard {...props} />}
    </div>
    {after}
  </li>
);
