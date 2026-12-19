/**
 * Wie der Lesebereich eine Unterhaltung zeigt (features/mail/conversation-view.tsx): als Karten,
 * alle Mails auf einmal (Standard), oder eine Mail mit den anderen als Zeilen darüber und darunter;
 * und ob die neueste Karte oben steht. Je Gerät wie die Gruppierung der Liste; der Speicher kann
 * fehlen.
 */
import { storedChoice } from "@/lib/stored-choice";

export type ConversationLayout = "cards" | "single";
export type ConversationOrder = "newest" | "oldest";

const layout = storedChoice<ConversationLayout>(
  "kontext.mail.conversation",
  ["cards", "single"],
  "cards",
);
const order = storedChoice<ConversationOrder>(
  "kontext.mail.conversation-order",
  ["newest", "oldest"],
  "newest",
);

export const useConversationLayout = layout.use;
export const setConversationLayout = layout.set;
export const useConversationOrder = order.use;
export const setConversationOrder = order.set;
