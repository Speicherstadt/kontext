/**
 * Die Unterhaltung im Lesebereich als Karten (Einstellung „Unterhaltung beim Lesen“), die neueste
 * oben, wenn nicht anders gewählt. Offen sind die neueste, die gewählte und die ungelesenen; die
 * übrigen stehen als Zeile da, in einer langen falten die älteren in der Mitte weg. Oben bleiben
 * Betreff und Beteiligte stehen; die Antwort an die neueste Mail steht unter ihrer Karte, am Handy
 * unten, wo der Daumen ist.
 */
import { useEffect, useState } from "react";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { personOf } from "@/lib/conversation";
import {
  type CardRow,
  type ConversationCard,
  cardRows,
  foldedIds,
  opensAtFirst,
} from "@/lib/conversation-cards";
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
  // Schmal, damit beim Scrollen Platz für den Text bleibt: das Postfach steht neben den Beteiligten.
  return (
    <header className="sticky top-0 z-10 -mx-1 flex flex-col gap-1.5 border-b border-border bg-bg px-1 pt-5 pb-3">
      <h2 className="m-0 text-[22px] leading-snug font-semibold">
        {subject || m.mail_no_subject()}
      </h2>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 empty:hidden">
        <SharedMailboxNote accountId={accountId} />
        {cards.length > 1 ? (
          <p className="m-0 text-[13px] text-muted">
            {m.mail_conversation_summary({ count: cards.length, people: people.join(", ") })}
          </p>
        ) : null}
      </div>
    </header>
  );
};

/**
 * Welche Karten offen sind, ob die gefalteten offen sind, und der Sprung zu einer Karte. Ob eine
 * Karte offen ist, steht fest, sobald sie zum ersten Mal da ist (lib/conversation-cards.ts): eine
 * ungelesene bleibt offen, wenn sie beim Öffnen gelesen wird; danach entscheidet die Hand.
 */
const useCardState = (email: Detail, cards: ConversationCard<EmailSummary>[]) => {
  const [opened, setOpened] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [unfolded, setUnfolded] = useState(false);
  const ids = cards.map((card) => card.mail.id);
  const newest = ids.at(-1) ?? email.id;
  const firstSeen = new Map(
    cards
      .filter((card) => !opened.has(card.mail.id))
      .map((card) => [card.mail.id, opensAtFirst(card, newest, email.id)] as const),
  );
  // Noch im Zeichnen festhalten, bevor eine offene Karte ihre Mail gelesen markiert.
  if (firstSeen.size) setOpened((before) => new Map([...before, ...firstSeen]));
  const isOpen = (id: string) => opened.get(id) ?? firstSeen.get(id) ?? true;
  const folded = unfolded ? [] : foldedIds(ids, new Set([email.id]));
  // Die in der Liste gewählte Mail liest man: war ihre Karte zu, geht sie auf.
  useEffect(() => {
    setOpened((before) =>
      before.get(email.id) === false ? new Map(before).set(email.id, true) : before,
    );
  }, [email.id]);
  const toggle = (id: string) =>
    setOpened((before) => new Map(before).set(id, !(before.get(id) ?? true)));
  // Öffnen, den Rest aufklappen, dann hinscrollen, sobald sie gezeichnet ist.
  const jump = (id: string) => {
    setUnfolded(true);
    setOpened((before) => new Map(before).set(id, true));
    // Der Fokus folgt, damit Tastatur und Screenreader dort weitermachen.
    requestAnimationFrame(() => {
      const card = document.getElementById(cardElementId(id));
      card?.scrollIntoView();
      card?.focus({ preventScroll: true });
    });
  };
  return { newest, isOpen, folded, unfold: () => setUnfolded(true), toggle, jump };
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
  const state = useCardState(email, cards);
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
              open={state.isOpen(row.card.mail.id)}
              selected={row.card.mail.id === email.id}
              onToggle={() => state.toggle(row.card.mail.id)}
              onJump={state.jump}
              after={
                // Die Antwort steht bei der Mail, auf die sie antwortet; am Handy unten.
                row.card.mail.id === state.newest ? (
                  <div className="hidden md:block">
                    <NewestReply accountId={accountId} id={state.newest} />
                  </div>
                ) : null
              }
            />
          ),
        )}
      </ol>
      {/* Am Handy bleibt die Antwort unten, wo der Daumen ist. */}
      <div className="sticky bottom-0 -mx-1 border-t border-border bg-bg px-1 py-2 md:hidden">
        <NewestReply accountId={accountId} id={state.newest} only />
      </div>
    </section>
  );
};
