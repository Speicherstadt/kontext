/**
 * The team chat as the app shows it: channel titles and order, messages grouped by day and by
 * author, text with links and @mentions, the @ suggestions while writing, and who has read a
 * message. Pure; what a channel and a message are: server/chat/chat.ts.
 */
import { m } from "@/paraglide/messages";
import type { Channel, ChannelSummary, Message } from "../../server/chat/chat";
import type { MentionToken } from "./chat-format";
import { dateKey } from "./jscalendar";

export type { MailCopy, Reaction, Replies } from "../../server/chat/chat";
export {
  channelName,
  isSealed,
  MAIL_COPY_TYPE,
  RETENTION_DAYS,
  toggleReaction,
} from "../../server/chat/chat";

import { LOCALE } from "./locale";

export type { Channel, ChannelSummary, Message };

export type Person = { id: string; name: string };

/** "Sandra Klein" → "Sandra". */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/**
 * How a channel is called: its name, the mailbox for a mailbox channel, the other people for a
 * direct one (one: the full name; several: first names).
 */
export const channelTitle = (
  channel: Pick<Channel, "kind" | "name" | "accountId" | "members">,
  me: string,
  nameOf: (id: string) => string,
  accountName: (id: string) => string,
): string => {
  if (channel.kind === "mailbox") return accountName(channel.accountId ?? "");
  if (channel.kind !== "direct") return channel.name ?? "";
  const others = channel.members.filter((member) => member !== me);
  if (others.length === 0) return nameOf(me);
  if (others.length === 1) return nameOf(others[0]!);
  return others.map((id) => firstName(nameOf(id))).join(", ");
};

const KIND_ORDER = { team: 0, mailbox: 1, channel: 2, direct: 3 } as const;

/** The channels of the sidebar: #allgemein, the mailboxes, the named ones by name. */
export const sortChannels = <T extends Channel>(channels: T[], title: (c: T) => string): T[] =>
  channels
    .filter((channel) => channel.kind !== "direct")
    .sort(
      (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || title(a).localeCompare(title(b), "de"),
    );

/** The direct conversations, the latest first. */
export const sortDirect = <T extends Channel>(channels: T[]): T[] =>
  channels
    .filter((channel) => channel.kind === "direct")
    .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));

/** Unread messages for the badges; muted channels do not count. */
export const totalUnread = (channels: Pick<ChannelSummary, "unread" | "muted">[]): number =>
  channels.reduce((sum, channel) => sum + (channel.muted ? 0 : channel.unread), 0);

/** Several messages of one person close together show under one name. */
const RUN_MINUTES = 5;

export type MessageRun = { authorId: string; createdAt: string; messages: Message[] };
export type TimelineItem =
  | { kind: "day"; key: string; label: string }
  | { kind: "new"; key: string }
  | ({ kind: "run" } & MessageRun);

export const dayLabel = (day: string, today: string, yesterday: string): string => {
  if (day === today) return m.chat_today();
  if (day === yesterday) return m.chat_yesterday();
  return new Date(`${day}T12:00:00`).toLocaleDateString(LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

/**
 * Wo die Linie für neue Nachrichten steht: vor der ersten Nachricht anderer nach `readUpTo`;
 * -1, wenn der Kanal nie gelesen wurde oder nichts Neues kam.
 */
const firstNew = (messages: Message[], unread?: { me: string; readUpTo: string | null }) => {
  const readUpTo = unread?.readUpTo;
  if (!readUpTo) return -1;
  return messages.findIndex(
    (message) =>
      message.authorId !== unread.me &&
      new Date(message.createdAt).getTime() > Date.parse(readUpTo),
  );
};

/**
 * Oldest first: a line per day, runs of one person's messages, and a line where the messages
 * of others begin that came after `readUpTo` (none when the channel was never read).
 */
export const timeline = (
  messages: Message[],
  now: Date,
  unread?: { me: string; readUpTo: string | null },
): TimelineItem[] => {
  const today = dateKey(now);
  const yesterday = dateKey(new Date(now.getTime() - 86_400_000));
  const days = messages.map((message) => dateKey(new Date(message.createdAt)));
  const newAt = firstNew(messages, unread);
  const newDay = (index: number) => index === 0 || days[index] !== days[index - 1];
  const continuesRun = (index: number) => {
    const previous = messages[index - 1];
    const message = messages[index];
    return (
      !!previous &&
      !!message &&
      !newDay(index) &&
      index !== newAt &&
      previous.authorId === message.authorId &&
      Date.parse(message.createdAt) - Date.parse(previous.createdAt) <= RUN_MINUTES * 60_000
    );
  };
  const starts = messages.flatMap((_, index) => (continuesRun(index) ? [] : [index]));
  return starts.flatMap((start, order): TimelineItem[] => {
    const message = messages[start]!;
    const key = days[start]!;
    return [
      ...(newDay(start)
        ? [{ kind: "day" as const, key, label: dayLabel(key, today, yesterday) }]
        : []),
      ...(start === newAt ? [{ kind: "new" as const, key: `new-${message.id}` }] : []),
      {
        kind: "run",
        authorId: message.authorId,
        createdAt: message.createdAt,
        messages: messages.slice(start, starts[order + 1]),
      },
    ];
  });
};

export type Segment =
  | { kind: "text"; text: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "mention"; text: string; id: string };

const URL_PATTERN = /https?:\/\/[^\s<>"]+/g;
/** Punctuation that ends a sentence, not the link. */
const TRAILING = /[.,;:!?)\]]+$/;

/**
 * Der Text um die Fundstellen herum als `between`, die Fundstellen als `found`, in der Reihenfolge
 * des Textes. Die Fundstellen überlappen nicht und stehen aufsteigend.
 */
const around = <T extends { start: number; end: number }>(
  text: string,
  matches: T[],
  between: (part: string) => Segment[],
  found: (match: T) => Segment,
): Segment[] => {
  const ends = [0, ...matches.map(({ end }) => end)];
  return [
    ...matches.flatMap((match, index) => [
      ...between(text.slice(ends[index], match.start)),
      found(match),
    ]),
    ...between(text.slice(ends.at(-1))),
  ];
};

const plain = (text: string): Segment[] => (text ? [{ kind: "text", text }] : []);

const links = (text: string): Segment[] =>
  around(
    text,
    [...text.matchAll(URL_PATTERN)].map((match) => {
      const href = match[0].replace(TRAILING, "");
      const start = match.index ?? 0;
      return { href, start, end: start + href.length };
    }),
    plain,
    ({ href }) => ({ kind: "link", text: href, href }),
  );

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "@Anna Weber" and "@Anna" for each person, the longest first so "@Anna Weber" is not cut to "@Anna". */
export const mentionTokens = (mentioned: Person[]): MentionToken[] =>
  mentioned
    .flatMap((person) => [
      { id: person.id, token: `@${person.name}` },
      { id: person.id, token: `@${firstName(person.name)}` },
    ])
    .sort((a, b) => b.token.length - a.token.length);

/**
 * The text in parts: links, and "@Anna" or "@Anna Weber" for the people the message mentions
 * (names of people it does not mention stay plain text).
 */
export const segments = (text: string, mentioned: Person[]): Segment[] => {
  const names = mentionTokens(mentioned);
  if (!names.length) return links(text);
  // Die Alternation probiert an jeder Stelle die Namen in der Reihenfolge von `names`: die
  // früheste Stelle gewinnt, bei gleicher Stelle der längere Name.
  const pattern = new RegExp(names.map(({ token }) => escapeRegExp(token)).join("|"), "g");
  return around(
    text,
    [...text.matchAll(pattern)].map((match) => {
      const start = match.index ?? 0;
      return { token: match[0], start, end: start + match[0].length };
    }),
    links,
    ({ token }) => ({
      kind: "mention",
      text: token,
      id: names.find((name) => name.token === token)?.id ?? "",
    }),
  );
};

/** What is being typed after an "@" just before the cursor, or null when no mention is. */
export const mentionQuery = (text: string, caret: number): string | null => {
  const match = /(?:^|\s)@([\p{L}\p{N}.-]*)$/u.exec(text.slice(0, caret));
  return match ? (match[1] ?? "") : null;
};

/** The people whose name starts with the query (first or last name). */
export const mentionSuggestions = (people: Person[], query: string, me: string): Person[] => {
  const q = query.toLocaleLowerCase("de-DE");
  return people
    .filter((person) => person.id !== me)
    .filter((person) =>
      person.name
        .toLocaleLowerCase("de-DE")
        .split(/\s+/)
        .some((part) => part.startsWith(q)),
    )
    .slice(0, 6);
};

/** Puts "@Anna " in place of the "@an" before the cursor. */
export const insertMention = (
  text: string,
  caret: number,
  person: Person,
): { text: string; caret: number } => {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  const token = `@${firstName(person.name)} `;
  return { text: before.slice(0, at) + token + text.slice(caret), caret: at + token.length };
};

/** Of the mentions picked while writing, the ones still in the text. */
export const keptMentions = (text: string, picked: Person[]): string[] => [
  ...new Set(
    picked
      .filter(
        (person) => text.includes(`@${firstName(person.name)}`) || text.includes(`@${person.name}`),
      )
      .map((person) => person.id),
  ),
];

/** The others who have read up to this message. */
export const readBy = (
  message: Pick<Message, "createdAt" | "authorId">,
  reads: Record<string, string>,
): string[] =>
  Object.entries(reads)
    .filter(
      ([member, at]) =>
        member !== message.authorId && Date.parse(at) >= Date.parse(message.createdAt),
    )
    .map(([member]) => member);

/** A line of a found message around the words: "… Rohr DN 50 bestellen, morgen …". */
export const snippet = (text: string, words: string, size = 120): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = flat.toLocaleLowerCase("de-DE").indexOf(words.trim().toLocaleLowerCase("de-DE"));
  const start = at > 40 ? at - 30 : 0;
  // Not in the middle of a word.
  const part = flat.slice(start, start + size).replace(start > 0 ? /^\S*\s/ : /^/, "");
  return `${start > 0 ? "…" : ""}${part}${start + size < flat.length ? "…" : ""}`;
};

/** "10:04", "Gestern", "Mi.", "14.10." */
export const shortTime = (iso: string, now = new Date()): string => {
  const at = new Date(iso);
  const day = dateKey(at);
  if (day === dateKey(now)) {
    return at.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
  }
  if (day === dateKey(new Date(now.getTime() - 86_400_000))) return m.chat_yesterday();
  if (now.getTime() - at.getTime() < 6 * 86_400_000) {
    return at.toLocaleDateString(LOCALE, { weekday: "short" });
  }
  return at.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit" });
};
