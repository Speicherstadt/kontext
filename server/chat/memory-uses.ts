import type { EmojiUse } from "../../src/lib/emoji-ranking";

/** Wer wann womit reagiert hat: Die Nachricht selbst kennt nur wer und womit. */
export const createUses = (now: () => Date) => {
  const uses: (EmojiUse & { messageId: string; memberId: string })[] = [];
  const forget = (gone: (use: (typeof uses)[number]) => boolean) =>
    uses.splice(0, uses.length, ...uses.filter((use) => !gone(use)));
  return {
    set: (messageId: string, memberId: string, emoji: string, on: boolean) => {
      forget((u) => u.messageId === messageId && u.memberId === memberId && u.emoji === emoji);
      if (on) uses.push({ messageId, memberId, emoji, at: now() });
    },
    forgetMessage: (id: string) => forget((use) => use.messageId === id),
    of: async (memberId: string, since: Date) =>
      uses.filter((use) => use.memberId === memberId && use.at >= since),
  };
};
