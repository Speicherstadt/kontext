/**
 * Die Unterhaltung im Lesebereich als Karten (Einstellung „Unterhaltung beim Lesen“): jede Mail
 * offen, die neueste oben, wenn nicht anders gewählt; in einer langen falten die älteren in der
 * Mitte weg. Der Kopf bleibt beim Scrollen oben, mit Betreff und der Antwort an die neueste Mail, damit
 * man von überall antworten kann; am Handy steht diese Antwort unten.
 */
import { useEffect, useState } from "react";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { personOf } from "@/lib/conversation";
import { type CardRow, cardRows, foldedIds } from "@/lib/conversation-cards";
import { displayName } from "@/lib/format";
import { useConversationOrder } from "@/mail-core/conversation-settings";
import { useShownSubject } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { cardElementId, MailCard } from "./mail-card";
import { type Detail, MailMeta, SharedMailboxNote } from "./mail-parts";
import { useEmail } from "./queries";
import { QuickReply, ReplyButtons } from "./reply-buttons";
import { useConversationCards } from "./use-conversation-cards";

type Props = { accountId: string; mailbox: Mailbox; email: Detail };

/** Die Antwort an die neueste Mail; ihr Detail sagt, wohin sie geht (reply-buttons.tsx). */
const NewestReply = ({
  accountId,
  id,
  only = false,
}: {
  accountId: string;
  id: string;
  /** Nur „Antworten an …“ (am Handy unten; die anderen stehen im Menü der Karte). */
  only?: boolean;
}) => {
  const { data: newest } = useEmail(accountId, id);
  if (!newest) return null;
  return only ? (
    <div className="flex">
      <QuickReply accountId={accountId} email={newest} />
    </div>
  ) : (
    <ReplyButtons accountId={accountId} email={newest} />
  );
};

const Head = ({
  accountId,
  email,
  cards,
}: {
  accountId: string;
  email: Detail;
  cards: ReturnType<typeof useConversationCards>;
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

/** Welche Karten von Hand zu sind, ob die gefalteten offen sind, und der Sprung zu einer Karte. */
const useCardState = (email: Detail, ids: string[]) => {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [unfolded, setUnfolded] = useState(false);
  const folded = unfolded ? [] : foldedIds(ids, new Set([email.id]));
  // Die in der Liste gewählte Mail liest man: war ihre Karte von Hand zu, geht sie wieder auf.
  useEffect(() => {
    setClosed((before) =>
      before.has(email.id) ? new Set([...before].filter((id) => id !== email.id)) : before,
    );
  }, [email.id]);
  const toggle = (id: string) =>
    setClosed((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // Öffnen, den Rest aufklappen, dann hinscrollen, sobald sie gezeichnet ist.
  const jump = (id: string) => {
    setUnfolded(true);
    setClosed((before) => new Set([...before].filter((other) => other !== id)));
    // Der Fokus folgt, damit Tastatur und Screenreader dort weitermachen.
    requestAnimationFrame(() => {
      const card = document.getElementById(cardElementId(id));
      card?.scrollIntoView();
      card?.focus({ preventScroll: true });
    });
  };
  return { closed, folded, unfold: () => setUnfolded(true), toggle, jump };
};

const FoldedRow = ({ count, onUnfold }: { count: number; onUnfold: () => void }) => (
  <button
    type="button"
    onClick={onUnfold}
    className="h-8 w-full rounded-xl border border-dashed border-border text-[13px] text-muted hover:bg-hover hover:text-fg"
  >
    {count === 1 ? m.mail_card_folded_one() : m.mail_card_folded({ count })}
  </button>
);

export const ConversationView = ({ accountId, mailbox, email }: Props) => {
  const cards = useConversationCards(accountId, mailbox, email);
  const ids = cards.map((card) => card.mail.id);
  const state = useCardState(email, ids);
  const rows: CardRow<EmailSummary>[] = cardRows(
    cards,
    state.folded,
    useConversationOrder() === "newest",
  );
  const first = rows[0]?.kind === "card" ? rows[0].card.mail.id : undefined;
  // Zur in der Liste gewählten Mail, wenn sie nicht die erste Karte ist, sobald der Thread da ist.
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
      {/* Die Mails als Liste: die Karten sind ihre Einträge, gefaltete eine Zeile dazwischen. */}
      <ol className="flex flex-col gap-3">
        {rows.map((row) =>
          row.kind === "folded" ? (
            <li key={`folded-${row.id}`}>
              <FoldedRow count={row.count} onUnfold={state.unfold} />
            </li>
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
      </ol>
      {/* Am Handy bleibt die Antwort unten, wo der Daumen ist. */}
      <div className="sticky bottom-0 -mx-1 border-t border-border bg-bg px-1 py-2 md:hidden">
        <NewestReply accountId={accountId} id={newest} only />
      </div>
    </section>
  );
};
