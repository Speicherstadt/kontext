/**
 * How the reading pane shows a conversation (features/mail/conversation-view.tsx): as cards, every
 * mail of it at once (the default), or one mail with the others as lines above and below it; and
 * whether the newest card stands on top. Per device, like the mail list's grouping; storage may be
 * missing.
 */
import { useSyncExternalStore } from "react";

export type ConversationLayout = "cards" | "single";
export type ConversationOrder = "newest" | "oldest";

/** One choice of a few, kept in the browser; until the page reloads also where storage is refused. */
const storedChoice = <T extends string>(key: string, values: readonly T[], fallback: T) => {
  const read = (): T => {
    try {
      const value = window.localStorage.getItem(key);
      return values.find((candidate) => candidate === value) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const listeners = new Set<() => void>();
  const state = { current: typeof window === "undefined" ? fallback : read() };
  const set = (value: T) => {
    state.current = value;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Private windows may refuse storage; the choice then lasts until the page is reloaded.
    }
    for (const listener of listeners) listener();
  };
  const use = (): T =>
    useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => state.current,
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
