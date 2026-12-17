/**
 * Wie der Lesebereich eine Unterhaltung zeigt (features/mail/conversation-view.tsx): als Karten,
 * alle Mails auf einmal (Standard), oder eine Mail mit den anderen als Zeilen darüber und darunter;
 * und ob die neueste Karte oben steht. Je Gerät wie die Gruppierung der Liste; der Speicher kann
 * fehlen.
 */
import { useSyncExternalStore } from "react";

export type ConversationLayout = "cards" | "single";
export type ConversationOrder = "newest" | "oldest";

/** Eine Wahl unter wenigen, im Browser gespeichert; ohne Speicher der Standard (thread-view.ts). */
const storedChoice = <T extends string>(key: string, values: readonly T[], fallback: T) => {
  const listeners = new Set<() => void>();
  // Ein String ist als Snapshot stabil (useSyncExternalStore vergleicht mit Object.is).
  const read = (): T => {
    try {
      const value = window.localStorage.getItem(key);
      return values.find((candidate) => candidate === value) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const set = (value: T) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Private Fenster verweigern den Speicher; dann bleibt es beim Standard.
    }
    for (const listener of listeners) listener();
  };
  const use = (): T =>
    useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      read,
      () => fallback,
    );
  return { set, use };
};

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
