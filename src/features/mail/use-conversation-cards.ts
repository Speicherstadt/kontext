/**
 * Die Karten der gelesenen Unterhaltung (lib/conversation-cards.ts) mit den Ordnern, die
 * entscheiden, was zählt; und an welche Mail eine Antwort geht: als Karten an die neueste, wie im
 * Kopf (conversation-view.tsx), auch über die Tasten und das Menü der Werkzeugleiste.
 */
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { conversationCards } from "@/lib/conversation-cards";
import { findRole } from "@/lib/mailboxes";
import { useConversationLayout } from "@/mail-core/conversation-settings";
import { useThread } from "./conversation";
import { useMailboxes } from "./queries";

/** Die Karten: der Thread, sobald er geladen ist, bis dahin die Mail allein. */
export const useConversationCards = (accountId: string, mailbox: Mailbox, email: EmailSummary) => {
  const thread = useThread(accountId, email.threadId);
  const { data: mailboxes = [] } = useMailboxes(accountId);
  // Papierkorb und Spam zählen nicht, außer man liest darin.
  const hidden = [findRole(mailboxes, "trash")?.id, findRole(mailboxes, "junk")?.id].filter(
    (id): id is string => Boolean(id) && id !== mailbox.id,
  );
  return conversationCards<EmailSummary>(
    thread ?? [],
    email,
    hidden,
    findRole(mailboxes, "sent")?.id,
    findRole(mailboxes, "scheduled")?.id,
  );
};

/** Wohin eine Antwort geht: als Karten an die neueste der Unterhaltung, sonst an die gelesene. */
export const useAnswerTarget = (accountId: string, mailbox: Mailbox, email: EmailSummary) => {
  const cards = useConversationCards(accountId, mailbox, email);
  const newest = cards.at(-1)?.mail.id ?? email.id;
  return useConversationLayout() === "cards" ? newest : email.id;
};
