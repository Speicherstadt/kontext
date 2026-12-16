/**
 * The cards of the conversation being read (lib/conversation-cards.ts), with the folders that
 * decide what counts; and which mail an answer goes to: as cards the conversation's newest, as in
 * its head (conversation-view.tsx), also for the keys and the toolbar's menu.
 */
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { conversationCards } from "@/lib/conversation-cards";
import { findRole } from "@/lib/mailboxes";
import { useConversationLayout } from "@/mail-core/conversation-settings";
import { useThread } from "./conversation";
import { useMailboxes } from "./queries";

/** The cards: the thread once it is loaded, the mail alone until then. */
export const useConversationCards = (accountId: string, mailbox: Mailbox, email: EmailSummary) => {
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

/** The mail an answer goes to: as cards the conversation's newest, else the one being read. */
export const useAnswerTarget = (accountId: string, mailbox: Mailbox, email: EmailSummary) => {
  const cards = useConversationCards(accountId, mailbox, email);
  const newest = cards.at(-1)?.mail.id ?? email.id;
  return useConversationLayout() === "cards" ? newest : email.id;
};
