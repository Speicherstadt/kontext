/**
 * Der Name eines Knopfs, der mit einem Emoji reagiert, für Vorleseprogramme: das Emoji und sein Wort
 * („Mit 🔧 schraubenschlüssel reagieren“). Eins ohne Wort (Hautton) steht für sich.
 */
import { type Emoji, emojiName } from "@/lib/emoji";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";

export const reactLabel = (emoji: Emoji): string => {
  const name = emojiName(emoji, getLocale());
  return m.chat_react_with({ emoji: name === emoji.emoji ? name : `${emoji.emoji} ${name}` });
};
