/**
 * Emojis on a message: the chips under it (count, mine marked, who in the tooltip; a click adds or
 * takes away one's own) and the button with the quick choices, and "+" for any other emoji
 * (emoji-picker.tsx).
 */
import { Plus, SmilePlus } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import type { Message } from "@/lib/chat";
import { QUICK_REACTIONS, reactionNames } from "@/lib/chat-threads";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { EmojiPicker } from "./emoji-picker";

/** Which emojis show beside a message: the quick ones, every one, or none (null). */
export type ShownEmojis = "quick" | "all" | null;

/**
 * The emojis to choose from, beside `children`, which hold what they hang on (`ReactionTrigger`,
 * or a `PopoverAnchor` where the message's menu opens them too). `back` gets the focus on closing
 * where that button isn't shown.
 */
export const ReactionPopover = ({
  shown,
  onShown,
  onPick,
  back,
  children,
}: {
  shown: ShownEmojis;
  onShown: (shown: ShownEmojis) => void;
  onPick: (emoji: string) => void;
  back?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) => {
  const pick = (emoji: string) => {
    onPick(emoji);
    onShown(null);
  };
  return (
    <PopoverRoot open={shown !== null} onOpenChange={(next) => onShown(next ? "quick" : null)}>
      {children}
      <PopoverContent
        side="top"
        align="end"
        sideOffset={6}
        aria-label={m.chat_react()}
        collisionPadding={8}
        onCloseAutoFocus={(event) => {
          if (!back?.current || document.activeElement !== document.body) return;
          event.preventDefault();
          back.current.focus({ preventScroll: true });
        }}
        className={cn(
          "z-50 border border-border bg-bg shadow-lg",
          shown === "all" ? "h-[360px] w-[340px] rounded-xl p-2" : "flex gap-0.5 rounded-full p-1",
        )}
      >
        {shown === "all" ? (
          <EmojiPicker onPick={pick} className="h-full" />
        ) : (
          <>
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={m.chat_react_with({ emoji })}
                onClick={() => pick(emoji)}
                className="tap-area flex size-9 items-center justify-center rounded-full text-[22px] transition-[transform,background-color] hover:bg-hover active:scale-[0.97]"
              >
                {emoji}
              </button>
            ))}
            <Tooltip label={m.emoji_more()} side="top">
              <button
                type="button"
                aria-label={m.emoji_more()}
                onClick={() => onShown("all")}
                className="tap-area flex size-9 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
              >
                <Plus size={20} />
              </button>
            </Tooltip>
          </>
        )}
      </PopoverContent>
    </PopoverRoot>
  );
};

export const ReactionTrigger = ({ className }: { className?: string }) => (
  <PopoverTrigger asChild>
    <Tooltip label={m.chat_react()} side="top">
      <button type="button" aria-label={m.chat_react()} className={className}>
        <SmilePlus size={16} />
      </button>
    </Tooltip>
  </PopoverTrigger>
);

/** The button with its emojis, for the end of the chips. */
const ReactionPicker = ({ onPick }: { onPick: (emoji: string) => void }) => {
  const [shown, setShown] = useState<ShownEmojis>(null);
  return (
    <ReactionPopover shown={shown} onShown={setShown} onPick={onPick}>
      <ReactionTrigger className="flex h-7 items-center rounded-full border border-dashed border-border px-2 text-muted hover:border-muted hover:text-fg" />
    </ReactionPopover>
  );
};

export const ReactionBar = ({
  message,
  me,
  nameOf,
  onReact,
}: {
  message: Message;
  me: string;
  nameOf: (id: string) => string;
  onReact: (emoji: string) => void;
}) =>
  message.reactions.length ? (
    <ul aria-label={m.chat_reactions()} className="m-0 flex list-none flex-wrap gap-1 p-0">
      {message.reactions.map((reaction) => {
        const mine = reaction.members.includes(me);
        const who = reactionNames(reaction, me, nameOf);
        return (
          <li key={reaction.emoji}>
            <Tooltip label={`${who}: ${reaction.emoji}`}>
              <button
                type="button"
                aria-pressed={mine}
                aria-label={m.chat_reaction_label({
                  emoji: reaction.emoji,
                  count: reaction.members.length,
                  names: who,
                })}
                onClick={() => onReact(reaction.emoji)}
                className={cn(
                  "tap-area flex h-8 items-center gap-1 rounded-full border px-2.5 text-[13px] transition-colors md:h-7 md:px-2",
                  mine
                    ? "border-accent/60 bg-accent/10 font-medium text-accent-ink"
                    : "border-border bg-bg text-muted hover:border-muted hover:text-fg",
                )}
              >
                <span className="text-[16px] leading-none">{reaction.emoji}</span>
                <span className="font-mono text-[12px]">{reaction.members.length}</span>
              </button>
            </Tooltip>
          </li>
        );
      })}
      {/* On a phone a long press on the message reacts; the chips stay alone under the bubble. */}
      <li className="hidden md:block">
        <ReactionPicker onPick={onReact} />
      </li>
    </ul>
  ) : null;
