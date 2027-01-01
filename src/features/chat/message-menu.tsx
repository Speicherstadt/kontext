/**
 * The menu of a message, one for the bar's "…" and the right-click: the quick reactions in a row,
 * "+" for every emoji, then the actions in the order of the phone's sheet (message-actions.tsx).
 * On a photo it starts with what one does with the photo instead of its text.
 */

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  Copy,
  Download,
  ImageUpscale,
  ListChecks,
  MessageSquareReply,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { KeyboardEvent } from "react";
import { useEmojiRanking } from "@/chat-core/use-emoji-ranking";
import { MenuItem, MenuSeparator } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { findEmoji } from "@/lib/emoji";
import { m } from "@/paraglide/messages";
import { reactLabel } from "./react-label";

/** What a message offers; a missing handler means the action isn't there. */
export type MessageActions = {
  onReact?: (emoji: string) => void;
  /** The emojis one has put on the message, marked in the row. */
  reacted?: string[];
  /** Shows every emoji beside the message. */
  onMoreEmojis?: () => void;
  onReply?: () => void;
  onCopy?: () => void;
  onMakeTask?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
};

/** What a photo in a message offers besides. */
export type PhotoActions = {
  onOpen: () => void;
  onCopy?: () => void;
  onSave?: () => void;
};

/**
 * Left and right go along the row, down leaves it at once: the actions are not eight keys away.
 * In the capture phase, before Radix takes "down" for the next emoji.
 */
const alongRow = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === "ArrowDown") {
    const row = event.currentTarget;
    const after = Array.from(
      row.closest('[role="menu"]')?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    ).find((item) => !row.contains(item));
    if (!after) return;
    event.preventDefault();
    event.stopPropagation();
    after.focus();
    return;
  }
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]'));
  const at = items.indexOf(event.target as HTMLElement);
  event.preventDefault();
  items[(at + step + items.length) % items.length]?.focus();
};

const emojiItem =
  "flex size-8 pointer-coarse:size-11 cursor-pointer items-center justify-center rounded-full outline-none data-[highlighted]:bg-hover";

const ReactionRow = ({ onReact, reacted = [], onMoreEmojis }: MessageActions) => {
  const { quick } = useEmojiRanking();
  return onReact ? (
    <>
      <Menu.Group
        aria-label={m.chat_react()}
        onKeyDownCapture={alongRow}
        className="flex justify-between gap-0.5 px-0.5 py-0.5"
      >
        {quick.map((emoji) => (
          <Menu.CheckboxItem
            key={emoji}
            checked={reacted.includes(emoji)}
            data-on={reacted.includes(emoji) || undefined}
            onCheckedChange={() => onReact(emoji)}
            aria-label={reactLabel(findEmoji(emoji))}
            className={cn(
              emojiItem,
              "text-[18px] leading-none",
              reacted.includes(emoji) &&
                "border border-accent bg-accent/10 data-[highlighted]:bg-accent/15",
            )}
          >
            {emoji}
          </Menu.CheckboxItem>
        ))}
        {onMoreEmojis ? (
          <Menu.Item
            onSelect={onMoreEmojis}
            aria-label={m.emoji_more()}
            className={cn(emojiItem, "text-muted data-[highlighted]:text-fg")}
          >
            <Plus size={16} />
          </Menu.Item>
        ) : null}
      </Menu.Group>
      <MenuSeparator />
    </>
  ) : null;
};

const PhotoItems = ({ onOpen, onCopy, onSave }: PhotoActions) => (
  <>
    <MenuItem onSelect={onOpen}>
      <ImageUpscale size={16} /> {m.chat_photo_show()}
    </MenuItem>
    {onCopy ? (
      <MenuItem onSelect={onCopy}>
        <Copy size={16} /> {m.chat_photo_copy()}
      </MenuItem>
    ) : null}
    {onSave ? (
      <MenuItem onSelect={onSave}>
        <Download size={16} /> {m.chat_photo_save()}
      </MenuItem>
    ) : null}
  </>
);

/**
 * Mit `photo` das Menü eines Bilds, ohne die Aktionen für den Text. Das des Browsers würde meist nur
 * die kleine Vorschau speichern und kopieren und kennt weder Reaktionen noch Antworten.
 */
export const MessageItems = ({
  actions,
  photo,
}: {
  actions: MessageActions;
  photo?: PhotoActions;
}) => {
  const { onReply, onMakeTask, onDelete } = actions;
  const onCopy = photo ? undefined : actions.onCopy;
  const onEdit = photo ? undefined : actions.onEdit;
  return (
    <>
      <ReactionRow {...actions} />
      {photo ? <PhotoItems {...photo} /> : null}
      {photo && (onReply || onMakeTask) ? <MenuSeparator /> : null}
      {onReply ? (
        <MenuItem onSelect={onReply}>
          <MessageSquareReply size={16} /> {m.chat_reply_in_thread()}
        </MenuItem>
      ) : null}
      {onCopy ? (
        <MenuItem onSelect={onCopy}>
          <Copy size={16} /> {m.chat_copy_text()}
        </MenuItem>
      ) : null}
      {onMakeTask ? (
        <MenuItem onSelect={onMakeTask}>
          <ListChecks size={16} /> {m.chat_make_task()}
        </MenuItem>
      ) : null}
      {onEdit || onDelete ? <MenuSeparator /> : null}
      {onEdit ? (
        <MenuItem onSelect={onEdit}>
          <Pencil size={16} /> {m.chat_edit_message()}
        </MenuItem>
      ) : null}
      {onDelete ? (
        <MenuItem onSelect={onDelete} className="text-danger">
          <Trash2 size={16} /> {m.chat_delete_message()}
        </MenuItem>
      ) : null}
    </>
  );
};
