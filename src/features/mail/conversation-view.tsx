/**
 * The conversation in the reading pane as cards (settings: "Unterhaltung beim Lesen"): every mail of
 * it, open, the newest on top unless one chose otherwise; in a long one the older ones in the middle
 * fold away. Its head stays at the top while scrolling, with the subject and the answer to the newest
 * mail, so one can answer from anywhere in it; on a phone that answer stands at the bottom.
 */
import { useEffect, useState } from "react";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { personOf } from "@/lib/conversation";
import { type CardRow, cardRows, conversationCards, foldedIds } from "@/lib/conversation-cards";
import { displayName } from "@/lib/format";
import { findRole } from "@/lib/mailboxes";
import { useConversationOrder } from "@/mail-core/conversation-settings";
import { useShownSubject } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { useThread } from "./conversation";
import { cardElementId, MailCard } from "./mail-card";
import { type Detail, MailMeta, SharedMailboxNote } from "./mail-parts";
import { useEmail, useMailboxes } from "./queries";
import { ReplyButtons } from "./reply-buttons";

type Props = { accountId: string; mailbox: Mailbox; email: Detail };

/** The cards: the thread once it is loaded, the mail alone until then. */
const useCards = (accountId: string, mailbox: Mailbox, email: Detail) => {
  const thread = useThread(accountId, email.threadId);
  const { data: mailboxes = [] } = useMailboxes(accountId);
  // Trash and spam do not count, unless one reads in them.
  const hidden = [findRole(mailboxes, "trash")?.id, findRole(mailboxes, "junk")?.id].filter(
    (id): id is string => Boolean(id) && id !== mailbox.id,
  );
  return conversationCards<EmailSummary>(
    thread ?? [],
    email,
    hidden,
    findRole(mailboxes, "sent")?.id,
  );
};

/** The answer to the newest mail; its Detail tells where the answer goes (reply-buttons.tsx). */
const NewestReply = ({ accountId, id }: { accountId: string; id: string }) => {
  const { data: newest } = useEmail(accountId, id);
  return newest ? <ReplyButtons accountId={accountId} email={newest} /> : null;
};

const Head = ({
  accountId,
  email,
  cards,
}: {
  accountId: string;
  email: Detail;
  cards: ReturnType<typeof useCards>;
}) => {
  const subject = useShownSubject({ id: email.id, subject: email.subject ?? null });
  const people = [...new Set(cards.map((card) => personOf(displayName(card.mail.from?.[0]))))];
  const newest = cards.at(-1)?.mail.id ?? email.id;
  return (
    <header className="sticky top-0 z-10 -mx-1 flex flex-col gap-2 border-b border-border bg-bg px-1 pt-5 pb-3">
      <SharedMailboxNote accountId={accountId} />
      <h2 className="m-0 text-[22px] leading-snug font-semibold">
        {subject || m.mail_no_subject()}
      </h2>
      {cards.length > 1 ? (
        <p className="m-0 text-[13px] text-muted">
          {m.mail_conversation_summary({ count: cards.length, people: people.join(", ") })}
        </p>
      ) : null}
      <div className="mt-1 hidden md:block">
        <NewestReply accountId={accountId} id={newest} />
      </div>
    </header>
  );
};

/** Which cards are closed by hand and whether the folded ones are shown; and going to a card. */
const useCardState = (email: Detail, ids: string[]) => {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [unfolded, setUnfolded] = useState(false);
  const folded = unfolded ? [] : foldedIds(ids, new Set([email.id]));
  const toggle = (id: string) =>
    setClosed((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // Open it, unfold the rest, then scroll to it once it is drawn.
  const jump = (id: string) => {
    setUnfolded(true);
    setClosed((before) => new Set([...before].filter((other) => other !== id)));
    requestAnimationFrame(() => document.getElementById(cardElementId(id))?.scrollIntoView());
  };
  return { closed, folded, unfold: () => setUnfolded(true), toggle, jump };
};

const FoldedRow = ({ count, onUnfold }: { count: number; onUnfold: () => void }) => (
  <button
    type="button"
    onClick={onUnfold}
    className="h-8 rounded-xl border border-dashed border-border text-[13px] text-muted hover:bg-hover hover:text-fg"
  >
    {count === 1 ? m.mail_card_folded_one() : m.mail_card_folded({ count })}
  </button>
);

export const ConversationView = ({ accountId, mailbox, email }: Props) => {
  const cards = useCards(accountId, mailbox, email);
  const ids = cards.map((card) => card.mail.id);
  const state = useCardState(email, ids);
  const rows: CardRow<EmailSummary>[] = cardRows(
    cards,
    state.folded,
    useConversationOrder() === "newest",
  );
  const first = rows[0]?.kind === "card" ? rows[0].card.mail.id : undefined;
  // The mail chosen in the list, when it is not the first card: there, once the thread is in.
  const loaded = cards.length > 1;
  useEffect(() => {
    if (loaded && first !== email.id) {
      document.getElementById(cardElementId(email.id))?.scrollIntoView();
    }
  }, [loaded, first, email.id]);
  const newest = cards.at(-1)?.mail.id ?? email.id;
  return (
    <section
      aria-label={m.mail_conversation_label()}
      className="mx-auto flex w-full max-w-[780px] flex-col gap-3 px-5 pb-8 md:px-6 xl:px-8"
    >
      <Head accountId={accountId} email={email} cards={cards} />
      <MailMeta accountId={accountId} email={email} />
      {rows.map((row) =>
        row.kind === "folded" ? (
          <FoldedRow key={`folded-${row.id}`} count={row.count} onUnfold={state.unfold} />
        ) : (
          <MailCard
            key={row.card.mail.id}
            accountId={accountId}
            mailbox={mailbox}
            card={row.card}
            open={!state.closed.has(row.card.mail.id)}
            selected={row.card.mail.id === email.id}
            onToggle={() => state.toggle(row.card.mail.id)}
            onJump={state.jump}
          />
        ),
      )}
      {/* On a phone the answer stays at the bottom, where the thumb is. */}
      <div className="sticky bottom-0 -mx-1 border-t border-border bg-bg px-1 py-2 md:hidden">
        <NewestReply accountId={accountId} id={newest} />
      </div>
    </section>
  );
};
