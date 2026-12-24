/**
 * Eine Unterhaltung als Karten (features/mail/conversation-view.tsx): jede Mail des Threads der
 * Reihe nach, welche zuletzt von außen kam und welche zuletzt hinausging, welche auf eine ältere
 * Mail antwortet als die davor, und was in einer langen Unterhaltung wegfaltet. Rein; der Thread
 * ist der von JMAP (RFC 8621 §3).
 */
import type { EmailSummary } from "@/model/jmap";
import type { ThreadMail } from "./conversation";

export type CardMail = ThreadMail & Pick<EmailSummary, "messageId" | "inReplyTo">;

export type ConversationCard<T extends CardMail> = {
  mail: T;
  /** Die neueste Mail, die nicht von hier hinausging oder erst noch geht („Gesendet“, „Geplant“). */
  latestReceived: boolean;
  /** Die neueste Mail mit Kopie in „Gesendet“. */
  latestSent: boolean;
  /** Die Mail, auf die sie antwortet (In-Reply-To), wenn das nicht die direkt davor ist. */
  answers: T | null;
  /** Die anderen Kopien der Mail (gleiche Message-ID): gelesen und gelöscht mit ihr. */
  copies: T[];
};

/** Ab so vielen Mails falten die älteren in der Mitte weg. */
export const FOLD_FROM = 10;

const time = (mail: Pick<EmailSummary, "receivedAt">) => Date.parse(mail.receivedAt);

/** Welche Mail es ist: Kopien einer Mail (selbst in Cc, eine Liste) tragen dieselbe Message-ID. */
const keyOf = (mail: CardMail) => mail.messageId?.[0] ?? mail.id;

/** Die Mail, deren Message-ID die Mail als erste in In-Reply-To nennt (RFC 5322 §3.6.4). */
const parentOf = <T extends CardMail>(mail: T, mails: T[]): T | null => {
  const parentId = mail.inReplyTo?.[0];
  if (!parentId) return null;
  return mails.find((other) => other !== mail && other.messageId?.includes(parentId)) ?? null;
};

/** Eine Karte je Mail: von ihren Kopien die gelesene, sonst die in „Gesendet“, sonst die erste. */
const oneOfEach = <T extends CardMail>(mails: T[], current: T, inSent: (mail: T) => boolean) =>
  mails.filter((mail) => {
    const copies = mails.filter((other) => keyOf(other) === keyOf(mail));
    return (copies.find((copy) => copy === current) ?? copies.find(inSent) ?? copies[0]) === mail;
  });

/**
 * Die Karten einer Unterhaltung, älteste zuerst. Entwürfe und was im Papierkorb oder Spam liegt
 * (`hidden`), zählen nicht; die gelesene Mail immer, auch wenn sie selbst dort liegt. Eine Mail mit
 * Kopie in „Gesendet“ zählt als gesendet, auch wo die Karte eine andere Kopie zeigt; eine in
 * „Geplant“ (`scheduledId`) weder als empfangen noch als gesendet.
 */
export const conversationCards = <T extends CardMail>(
  thread: T[],
  current: T,
  hidden: string[],
  sentId: string | undefined,
  scheduledId?: string,
): ConversationCard<T>[] => {
  const counted = [
    ...thread
      .filter((mail) => mail.id !== current.id && !mail.keywords.$draft)
      .filter((mail) => !Object.keys(mail.mailboxIds).some((id) => hidden.includes(id))),
    current,
  ];
  const inSent = (mail: T) => Boolean(sentId && mail.mailboxIds[sentId]);
  const sentKeys = new Set(counted.filter(inSent).map(keyOf));
  const sent = (mail: T) => sentKeys.has(keyOf(mail));
  const waits = (mail: T) => Boolean(scheduledId && mail.mailboxIds[scheduledId]);
  const mails = oneOfEach(counted, current, inSent).sort((a, b) => time(a) - time(b));
  const latestReceived = mails.findLast((mail) => !sent(mail) && !waits(mail));
  const latestSent = mails.findLast((mail) => sent(mail) && !waits(mail));
  return mails.map((mail, index) => {
    const parent = parentOf(mail, mails);
    return {
      mail,
      copies: counted.filter((other) => other !== mail && keyOf(other) === keyOf(mail)),
      // Bei nur einer Mail sagt die Markierung nichts.
      latestReceived: mails.length > 1 && mail === latestReceived,
      latestSent: mails.length > 1 && mail === latestSent,
      answers: parent && parent !== mails[index - 1] ? parent : null,
    };
  });
};

/**
 * Ob eine Karte offen beginnt: die neueste, die in der Liste gewählte und jede ungelesene, auch
 * wenn nur eine Kopie ungelesen ist. Ältere, schon gelesene stehen als Zeile da, damit eine lange
 * Unterhaltung nicht alles auf einmal zeigt und nur gelesen wird, was man vor sich hat.
 */
export const opensAtFirst = <T extends CardMail>(
  card: ConversationCard<T>,
  newestId: string,
  selectedId: string,
): boolean =>
  card.mail.id === newestId ||
  card.mail.id === selectedId ||
  [card.mail, ...card.copies].some((mail) => !mail.keywords.$seen);

/**
 * Was in einer langen Unterhaltung wegfaltet (IDs, älteste zuerst): alle außer der ersten und den
 * drei neuesten, und nie eine aus `keep` (die gelesene, eine von Hand geöffnete).
 */
export const foldedIds = (ids: string[], keep: ReadonlySet<string>): string[] =>
  ids.length < FOLD_FROM ? [] : ids.slice(1, -3).filter((id) => !keep.has(id));

export type CardRow<T extends CardMail> =
  | { kind: "card"; card: ConversationCard<T> }
  | { kind: "folded"; id: string; count: number };

/** Die Zeilen, neueste oder älteste zuerst; jeder Lauf gefalteter Mails ist eine Zeile. */
export const cardRows = <T extends CardMail>(
  cards: ConversationCard<T>[],
  folded: readonly string[],
  newestFirst: boolean,
): CardRow<T>[] => {
  const ordered = newestFirst ? [...cards].reverse() : cards;
  const isFolded = (card: ConversationCard<T>) => folded.includes(card.mail.id);
  return ordered.flatMap((card, index): CardRow<T>[] => {
    if (!isFolded(card)) return [{ kind: "card", card }];
    // Ein Lauf gefalteter Mails ist eine Zeile, an seiner ersten.
    if (index > 0 && isFolded(ordered[index - 1]!)) return [];
    const end = ordered.slice(index).findIndex((next) => !isFolded(next));
    return [{ kind: "folded", id: card.mail.id, count: end < 0 ? ordered.length - index : end }];
  });
};
