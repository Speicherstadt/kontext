/**
 * Emojis on a message: the chips under it (count, mine marked, who in the tooltip; a click adds or
 * takes away one's own) and the button with the quick choices, and "+" for any other emoji
 * (emoji-picker.tsx).
 */

import { Plus, SmilePlus } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useEmojiRanking } from "@/chat-core/use-emoji-ranking";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import type { Message } from "@/lib/chat";
import { reactionNames } from "@/lib/chat-threads";
import { cn } from "@/lib/cn";
import { findEmoji } from "@/lib/emoji";
import { m } from "@/paraglide/messages";
import { EmojiPicker } from "./emoji-picker";
import type { HoverOpen } from "./hover-open";
import { reactLabel } from "./react-label";

/** Which emojis show beside a message: the quick ones, every one, or none (null). */
export type ShownEmojis = "quick" | "all" | null;

/** Ein eigenes Bauteil, das mit den Emojis aufgeht: So lange bleibt ihre Reihenfolge stehen. */
const QuickRow = ({ onPick, onMore }: { onPick: (emoji: string) => void; onMore: () => void }) => {
  const { quick } = useEmojiRanking();
  return (
    <>
      {quick.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-label={reactLabel(findEmoji(emoji))}
          onClick={() => onPick(emoji)}
          className="tap-area flex size-9 items-center justify-center rounded-full text-[22px] transition-[transform,background-color] hover:bg-hover active:scale-[0.97]"
        >
          {emoji}
        </button>
      ))}
      <Tooltip label={m.emoji_more()} side="top">
        <button
          type="button"
          aria-label={m.emoji_more()}
          onClick={onMore}
          className="tap-area flex size-9 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
        >
          <Plus size={20} />
        </button>
      </Tooltip>
    </>
  );
};

/**
 * The emojis to choose from, beside `children`, which hold what they hang on (`ReactionTrigger`,
 * or a `PopoverAnchor` where the message's menu opens them too). `back` gets the focus on closing
 * where the menu opened them. `hover`: they open under the mouse too (hover-open.ts).
 */
export const ReactionPopover = ({
  shown,
  onShown,
  onPick,
  back,
  hover,
  align = "end",
  children,
}: {
  shown: ShownEmojis;
  onShown: (shown: ShownEmojis) => void;
  onPick: (emoji: string) => void;
  back?: () => HTMLElement | null;
  hover?: HoverOpen;
  align?: "start" | "end";
  children: ReactNode;
}) => {
  const fromMenu = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  // "+" goes to the search like the menu's "+" (there Radix does it on opening): what one types
  // next would otherwise land in the draft, or nowhere.
  useEffect(() => {
    if (shown === "all") content.current?.querySelector("input")?.focus();
  }, [shown]);
  const pick = (emoji: string) => {
    onPick(emoji);
    onShown(null);
  };
  return (
    <PopoverRoot open={shown !== null} onOpenChange={(next) => onShown(next ? "quick" : null)}>
      {children}
      <PopoverContent
        ref={content}
        side="top"
        align={align}
        sideOffset={6}
        passing={hover?.passing}
        {...hover?.content}
        onOpenAutoFocus={(event) => {
          fromMenu.current = shown === "all";
          if (hover?.passing) event.preventDefault();
        }}
        // While they only pass, a click on them leaves the focus in the field one writes in.
        onMouseDown={(event) => {
          if (hover?.passing) event.preventDefault();
        }}
        aria-label={m.chat_react()}
        collisionPadding={8}
        onCloseAutoFocus={(event) => {
          // They took no focus, or something else has it by now: it stays there.
          if (hover?.byHover || document.activeElement !== document.body) event.preventDefault();
          else if (fromMenu.current && back) {
            event.preventDefault();
            back()?.focus({ preventScroll: true });
          }
          hover?.keep();
        }}
        className={cn(
          "z-50 border border-border bg-bg shadow-lg",
          shown === "all" ? "h-[360px] w-[340px] rounded-xl p-2" : "flex gap-0.5 rounded-full p-1",
        )}
      >
        {shown === "all" ? (
          <EmojiPicker onPick={pick} className="h-full" />
        ) : (
          <QuickRow
            onPick={pick}
            onMore={() => {
              hover?.keep();
              onShown("all");
            }}
          />
        )}
      </PopoverContent>
    </PopoverRoot>
  );
};

export const ReactionTrigger = ({
  className,
  hover,
}: {
  className?: string;
  hover?: HoverOpen;
}) => (
  <PopoverTrigger asChild {...hover?.trigger}>
    {/* The emojis say it themselves, where the hint would lie over them. */}
    <Tooltip label={hover?.open ? undefined : m.chat_react()} side="top">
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
