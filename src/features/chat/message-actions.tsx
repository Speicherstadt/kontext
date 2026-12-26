/**
 * What one can do with a message. On a desktop a small bar floats over the message's top right
 * corner while the pointer is on it (react, answer in the thread, more); it takes no room, so
 * nothing moves when it shows. A right-click on the message offers the actions as a menu. On a phone nothing sits next to the bubbles: a long press opens a
 * sheet with the quick reactions and the actions, as messengers do; "+" there shows every emoji.
 */
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ChevronLeft,
  Copy,
  Ellipsis,
  ListChecks,
  MessageSquareReply,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { QUICK_REACTIONS } from "@/lib/chat-threads";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { EmojiPicker } from "./emoji-picker";
import { ReactionPicker } from "./reactions";

/** What a message offers; a missing handler means the action isn't there. */
export type MessageActions = {
  onReact?: (emoji: string) => void;
  onReply?: () => void;
  onCopy?: () => void;
  onMakeTask?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
};

/**
 * The actions as menu items: behind the bar's "…" (without what the bar shows as buttons) and on
 * right-click, in the order of the phone's sheet.
 */
export const MessageItems = ({ actions }: { actions: MessageActions }) => {
  const { onReply, onCopy, onMakeTask, onEdit, onDelete } = actions;
  return (
    <>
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

const barButton =
  "flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg data-[state=open]:bg-hover data-[state=open]:text-fg";

/**
 * The bar over a message on a desktop: shown on hover, on focus by keyboard (not where a mouse left
 * it, or the bar stayed over the next message after deleting one) and while its menu is open, over
 * the bubble's outer corner (on the right of one's own, on the left of the others').
 */
export const HoverBar = ({ actions, side }: { actions: MessageActions; side: "start" | "end" }) => {
  const { onReact, onReply, onMakeTask, onEdit, onDelete } = actions;
  const more = onMakeTask || onEdit || onDelete;
  if (!onReact && !onReply && !more) return null;
  return (
    <div
      className={cn(
        "absolute -top-4 z-10 hidden items-center gap-0.5 rounded-lg border border-border bg-bg p-0.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 has-[:focus-visible]:opacity-100 has-[[data-state=open]]:opacity-100 md:flex",
        side === "end" ? "right-1" : "left-1",
      )}
    >
      {onReact ? <ReactionPicker onPick={onReact} className={barButton} /> : null}
      {onReply ? (
        <Tooltip label={m.chat_reply()} side="top">
          <button type="button" aria-label={m.chat_reply()} onClick={onReply} className={barButton}>
            <MessageSquareReply size={16} />
          </button>
        </Tooltip>
      ) : null}
      {more ? (
        <MenuRoot>
          <MenuTrigger asChild>
            <Tooltip label={m.chat_message_actions()} side="top">
              <button type="button" aria-label={m.chat_message_actions()} className={barButton}>
                <Ellipsis size={16} />
              </button>
            </Tooltip>
          </MenuTrigger>
          <MenuContent align="end">
            <MessageItems actions={{ onMakeTask, onEdit, onDelete }} />
          </MenuContent>
        </MenuRoot>
      ) : null}
    </div>
  );
};

const SheetAction = ({
  icon,
  label,
  danger = false,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  danger?: boolean;
  onSelect: () => void;
}) => (
  <button
    type="button"
    onClick={onSelect}
    className={cn(
      "flex h-12 w-full items-center gap-3.5 rounded-xl px-3 text-left text-[16px] hover:bg-hover active:bg-hover",
      danger && "text-danger",
    )}
  >
    {icon}
    {label}
  </button>
);

/**
 * Öffnet am Handy das Blatt ohne langen Druck: für Screenreader, und für die Tastatur im schmalen
 * Fenster (starker Zoom) sichtbar, sobald sie hier steht. Neben der Blase, nicht über ihrem Text:
 * Sie lässt immer 15 % der Breite frei.
 */
export const SheetButton = ({
  id,
  own,
  onOpen,
}: {
  id: string;
  own: boolean;
  onOpen: () => void;
}) => (
  <button
    type="button"
    id={id}
    aria-label={m.chat_message_actions()}
    onClick={onOpen}
    className={cn(
      "sr-only rounded-lg border border-border bg-bg text-muted shadow-sm focus-visible:not-sr-only focus-visible:absolute focus-visible:top-0 focus-visible:z-10 focus-visible:p-1.5 md:hidden",
      own ? "right-full focus-visible:mr-1" : "left-full focus-visible:ml-1",
    )}
  >
    <Ellipsis size={16} />
  </button>
);

/**
 * The sheet a long press opens on a phone: the quick reactions in a row, then the actions. Each
 * choice closes it first, so a dialog it opens (a task, the thread) isn't covered by it.
 */
export const ActionSheet = ({
  open,
  onOpenChange,
  actions,
  opener,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: MessageActions;
  /** Die id des Knopfs an der Nachricht: Dorthin kehren das Blatt und eine Rückfrage zurück. */
  opener: string;
}) => {
  // "+": every emoji in place of the actions, until the sheet closes.
  const [all, setAll] = useState(false);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setAll(false);
  };
  const choose = (action: () => void) => () => {
    close(false);
    action();
  };
  const { onReact, onReply, onCopy, onMakeTask, onEdit, onDelete } = actions;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={close}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-opener={opener}
          // Focus on the sheet, not ringed on the first emoji: a finger opened it.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          // Ohne `Dialog.Trigger` ließe Radix den Fokus fallen. Was die Wahl geöffnet hat (das Feld
          // zum Bearbeiten, eine Rückfrage), behält ihn.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (document.activeElement === document.body)
              document.getElementById(opener)?.focus({ preventScroll: true });
          }}
          className="fixed inset-x-0 bottom-[var(--keyboard-height,0px)] z-50 flex flex-col gap-2 rounded-t-2xl border border-border bg-bg px-3 pt-2 pb-[max(env(safe-area-inset-bottom),12px)] shadow-xl outline-none"
        >
          <span aria-hidden="true" className="mx-auto mb-1 h-1 w-10 rounded-full bg-border" />
          <DialogPrimitive.Title className="sr-only">
            {m.chat_message_actions()}
          </DialogPrimitive.Title>
          {onReact && all ? (
            <div className="flex h-[min(60dvh,440px)] flex-col gap-1">
              <button
                type="button"
                onClick={() => setAll(false)}
                className="tap-area flex h-10 w-fit items-center gap-1 px-1 text-[14px] text-muted"
              >
                <ChevronLeft size={20} /> {m.emoji_back()}
              </button>
              <EmojiPicker onPick={(emoji) => choose(() => onReact(emoji))()} className="flex-1" />
            </div>
          ) : null}
          {onReact && !all ? (
            <fieldset
              aria-label={m.chat_react()}
              className="m-0 flex min-w-0 justify-between border-0 border-b border-border px-1 pt-0 pb-3"
            >
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={m.chat_react_with({ emoji })}
                  onClick={choose(() => onReact(emoji))}
                  className="tap-area flex size-10 items-center justify-center rounded-full bg-subtle text-[22px] active:scale-110"
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                aria-label={m.emoji_more()}
                onClick={() => setAll(true)}
                className="tap-area flex size-10 items-center justify-center rounded-full bg-subtle text-muted"
              >
                <Plus size={20} />
              </button>
            </fieldset>
          ) : null}
          <div className={cn("flex flex-col", all && "hidden")}>
            {onReply ? (
              <SheetAction
                icon={<MessageSquareReply size={20} />}
                label={m.chat_reply_in_thread()}
                onSelect={choose(onReply)}
              />
            ) : null}
            {onCopy ? (
              <SheetAction
                icon={<Copy size={20} />}
                label={m.chat_copy_text()}
                onSelect={choose(onCopy)}
              />
            ) : null}
            {onMakeTask ? (
              <SheetAction
                icon={<ListChecks size={20} />}
                label={m.chat_make_task()}
                onSelect={choose(onMakeTask)}
              />
            ) : null}
            {onEdit ? (
              <SheetAction
                icon={<Pencil size={20} />}
                label={m.chat_edit_message()}
                onSelect={choose(onEdit)}
              />
            ) : null}
            {onDelete ? (
              <SheetAction
                icon={<Trash2 size={20} />}
                label={m.chat_delete_message()}
                danger
                onSelect={choose(onDelete)}
              />
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

/** Copies a message's text, and says so: on a phone the bubble's text can't be selected. */
export const useCopyText = () => {
  const toast = useToast();
  return (text: string) =>
    navigator.clipboard
      .writeText(text)
      .then(() => toast.show(m.chat_text_copied()))
      .catch((error: Error) => toast.show(m.common_error({ message: error.message }), "error"));
};
