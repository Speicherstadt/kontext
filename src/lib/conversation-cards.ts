/**
 * A conversation as cards (features/mail/conversation-view.tsx): every mail of the thread in order,
 * which came last from outside and which went out last, which one answers an older mail than the one
 * before it, and what folds away in a long conversation. Pure; the thread is JMAP's (RFC 8621 §3).
 */
import type { EmailSummary } from "@/model/jmap";
import type { ThreadMail } from "./conversation";

export type CardMail = ThreadMail & Pick<EmailSummary, "messageId" | "inReplyTo">;

export type ConversationCard<T extends CardMail> = {
  mail: T;
  /** The newest mail that did not go out from here (not in the Sent folder). */
  latestReceived: boolean;
  /** The newest mail in the Sent folder. */
  latestSent: boolean;
  /** The mail it answers (In-Reply-To), when that is not the one right before it. */
  answers: T | null;
};

/** From so many mails on, the older ones in the middle fold away. */
export const FOLD_FROM = 10;

const time = (mail: Pick<EmailSummary, "receivedAt">) => Date.parse(mail.receivedAt);

/** Which mail it is: copies of one mail (oneself in Cc, a list) carry the same Message-ID. */
const keyOf = (mail: CardMail) => mail.messageId?.[0] ?? mail.id;

/** The mail whose Message-ID the mail names first in In-Reply-To (RFC 5322 §3.6.4). */
const parentOf = <T extends CardMail>(mail: T, mails: T[]): T | null => {
  const parentId = mail.inReplyTo?.[0];
  if (!parentId) return null;
  return mails.find((other) => other !== mail && other.messageId?.includes(parentId)) ?? null;
};

/** One card per mail: of its copies the one being read, else the one in Sent, else the first. */
const oneOfEach = <T extends CardMail>(mails: T[], current: T, inSent: (mail: T) => boolean) =>
  mails.filter((mail) => {
    const copies = mails.filter((other) => keyOf(other) === keyOf(mail));
    return (copies.find((copy) => copy === current) ?? copies.find(inSent) ?? copies[0]) === mail;
  });

/**
 * The cards of a conversation, oldest first. Drafts and what lies in the trash or spam (`hidden`)
 * do not count; the mail being read always does, also when it lies there itself. A mail with a
 * copy in Sent counts as sent, also where the card shows another copy.
 */
export const conversationCards = <T extends CardMail>(
  thread: T[],
  current: T,
  hidden: string[],
  sentId: string | undefined,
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
  const mails = oneOfEach(counted, current, inSent).sort((a, b) => time(a) - time(b));
  const latestReceived = mails.findLast((mail) => !sent(mail));
  const latestSent = mails.findLast(sent);
  return mails.map((mail, index) => {
    const parent = parentOf(mail, mails);
    return {
      mail,
      latestReceived: mail === latestReceived,
      latestSent: mail === latestSent,
      answers: parent && parent !== mails[index - 1] ? parent : null,
    };
  });
};

/**
 * What folds away in a long conversation (ids oldest first): all but the first and the three
 * newest, and never one in `keep` (the mail being read, one opened by hand).
 */
export const foldedIds = (ids: string[], keep: ReadonlySet<string>): string[] =>
  ids.length < FOLD_FROM ? [] : ids.slice(1, -3).filter((id) => !keep.has(id));

export type CardRow<T extends CardMail> =
  | { kind: "card"; card: ConversationCard<T> }
  | { kind: "folded"; id: string; count: number };

/** The rows to show, newest first or oldest first; each run of folded mails is one row. */
export const cardRows = <T extends CardMail>(
  cards: ConversationCard<T>[],
  folded: readonly string[],
  newestFirst: boolean,
): CardRow<T>[] => {
  const ordered = newestFirst ? [...cards].reverse() : cards;
  const isFolded = (card: ConversationCard<T>) => folded.includes(card.mail.id);
  return ordered.flatMap((card, index): CardRow<T>[] => {
    if (!isFolded(card)) return [{ kind: "card", card }];
    // A run of folded mails is one row, at its first.
    if (index > 0 && isFolded(ordered[index - 1]!)) return [];
    const end = ordered.slice(index).findIndex((next) => !isFolded(next));
    return [{ kind: "folded", id: card.mail.id, count: end < 0 ? ordered.length - index : end }];
  });
};
