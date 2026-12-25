/**
 * Messages of one person close together, as bubbles: one's own on the right in the accent tint,
 * the others' on the left under their name (on a desktop with the avatar). Each message shows its
 * text, photos, files and cards, the tasks made from it, its reactions and answers, and its
 * actions.
 */
import { Ellipsis, ListChecks } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { isPending, shownKey } from "@/chat-core/queries";
import { Button } from "@/components/ui/button";
import { ContextMenu } from "@/components/ui/context-menu";
import { useLongPress } from "@/components/use-long-press";
import { useMediaQuery } from "@/components/use-media-query";
import { CallLine } from "@/features/calls/call-line";
import { ItemLink } from "@/features/links/item-link";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
import { useStatusLabel, useTasks } from "@/features/tasks/queries";
import { firstName, keptMentions, type Message, type MessageRun, type Person } from "@/lib/chat";
import { tasksOfMessage } from "@/lib/chat-cards";
import { hasNewReplies } from "@/lib/chat-threads";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";
import { ForgedNote, SealedLine, type Shown, useOpened, useSealedUrls } from "./confidential";
import {
  ActionSheet,
  HoverBar,
  type MessageActions,
  MessageItems,
  useCopyText,
} from "./message-actions";
import { MessageCard } from "./message-card";
import { MessageFiles } from "./message-files";
import { MessageText } from "./message-text";
import { ReactionBar } from "./reactions";
import { ThreadNote } from "./thread-note";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });

type Props = {
  run: MessageRun;
  me: string;
  people: Person[];
  nameOf: (id: string) => string;
  /** The message to point at (opened from a task), marked for a moment. */
  highlight?: string;
  onMakeTask: (message: Message) => void;
  onEdit: (message: Message, text: string, mentions: string[]) => void;
  onDelete: (message: Message) => void;
  onReact: (message: Message, emoji: string) => void;
  /** Opens the thread of a message; left out within a thread (no answers to answers). */
  onReply?: (message: Message) => void;
  /** Answers after this are marked as new. */
  readUpTo?: string | null;
  /** In the channel: the loaded message an answer shown there belongs to. */
  parentOf?: (id: string) => Message | undefined;
};

const replyTime = (iso: string) =>
  new Date(iso).toLocaleString(LOCALE, {
    timeZone: "Europe/Berlin",
    ...(new Date(iso).toDateString() === new Date().toDateString()
      ? { hour: "2-digit", minute: "2-digit" }
      : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
  });

/** "3 Antworten · zuletzt 10:42", with who answered; opens the thread. */
const RepliesLine = ({
  message,
  fresh,
  nameOf,
  onOpen,
}: {
  message: Message;
  fresh: boolean;
  nameOf: (id: string) => string;
  onOpen: () => void;
}) => {
  const replies = message.replies!;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex max-w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-[13px] hover:bg-hover"
    >
      <span className="flex shrink-0 gap-0.5">
        {replies.people.slice(0, 3).map((id) => (
          <ColleagueAvatar key={id} id={id} name={nameOf(id)} size={22} />
        ))}
      </span>
      <span className="font-medium text-accent">
        {replies.count === 1 ? m.chat_replies_one() : m.chat_replies({ count: replies.count })}
      </span>
      <span className="truncate text-muted">
        {m.chat_replies_last({ when: replyTime(replies.lastAt) })}
      </span>
      {fresh ? (
        <span className="shrink-0 rounded-full bg-accent-fill px-1.5 text-[11px] font-medium text-white">
          {m.chat_new_badge()}
        </span>
      ) : null}
    </button>
  );
};

/** Changing one's message in place: Enter saves, Escape leaves it as it was. */
const EditField = ({
  message,
  people,
  onSave,
  onCancel,
}: {
  message: Message;
  people: Person[];
  onSave: (text: string, mentions: string[]) => void;
  onCancel: () => void;
}) => {
  const [text, setText] = useState(message.text);
  const save = () => {
    const value = text.trim();
    if (!value) return;
    if (value === message.text) return onCancel();
    const mentioned = people.filter((person) => message.mentions.includes(person.id));
    onSave(value, keptMentions(value, mentioned));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      save();
    }
  };
  return (
    <div className="flex w-full max-w-[640px] flex-col gap-1.5">
      <textarea
        aria-label={m.chat_edit_message()}
        value={text}
        autoFocus
        onFocus={(event) => event.currentTarget.setSelectionRange(text.length, text.length)}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="field-sizing-content min-h-11 w-full resize-none rounded-xl border border-border bg-bg px-3 py-2 text-[16px] text-fg focus:border-muted md:text-[14px]"
      />
      <div className="flex justify-end gap-1.5">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {m.common_cancel()}
        </Button>
        <Button variant="primary" size="sm" disabled={!text.trim()} onClick={save}>
          {m.chat_save()}
        </Button>
      </div>
    </div>
  );
};

/** The message itself: its text as a bubble, or what stands for it. */
const Body = ({
  message,
  own,
  me,
  people,
}: {
  message: Shown;
  own: boolean;
  me: string;
  people: Person[];
}) => {
  if (message.call) return <CallLine call={message.call} channelId={message.channelId} own={own} />;
  if (message.deleted)
    return (
      <p className="m-0 rounded-2xl border border-dashed border-border px-3 py-1.5 text-[14px] text-muted">
        {m.chat_message_deleted()}
      </p>
    );
  if (message.sealed && message.sealed !== "valid" && message.sealed !== "invalid")
    return <SealedLine state={message.sealed} />;
  if (!message.text) return null;
  return (
    <div
      className={cn(
        "max-w-full rounded-2xl px-3 py-2 text-fg",
        own ? "rounded-br-md bg-bubble-own" : "rounded-bl-md bg-bubble",
      )}
    >
      <MessageText message={message} people={people} me={me} />
    </div>
  );
};

/** What one can do with this message: none while it is being sent or after it was deleted. */
const useActions = (
  message: Message,
  stored: Message,
  own: boolean,
  {
    onMakeTask,
    onEdit,
    onDelete,
    onReact,
    onReply,
  }: Pick<Props, "onMakeTask" | "onDelete" | "onReact" | "onReply"> & { onEdit: () => void },
): MessageActions => {
  const copy = useCopyText();
  if (isPending(message) || message.deleted) return {};
  const reacts = !message.call;
  return {
    onReact: reacts ? (emoji) => onReact(message, emoji) : undefined,
    onReply: reacts && onReply ? () => onReply(message) : undefined,
    onCopy: message.text ? () => copy(message.text) : undefined,
    onMakeTask: () => onMakeTask(stored),
    onEdit: own && message.text ? onEdit : undefined,
    onDelete: own ? () => onDelete(message) : undefined,
  };
};

/** The tasks made from a message, each a link to it with its status. */
const MadeTasks = ({ messageId }: { messageId: string }) => {
  const { tasks } = useTasks();
  const statusLabel = useStatusLabel();
  return tasksOfMessage(tasks, messageId).map((task) => (
    <ItemLink
      key={task.id}
      item={{ kind: "task", accountId: task.accountId, ref: task.id }}
      className="flex items-center gap-1.5 text-[12px] text-muted no-underline hover:text-fg"
    >
      <ListChecks size={14} aria-hidden="true" />
      {m.chat_task_made({ title: task.title, status: statusLabel(task) })}
    </ItemLink>
  ));
};

const Item = ({
  message: stored,
  own,
  me,
  people,
  nameOf,
  highlight,
  readUpTo = null,
  onReply,
  parentOf,
  ...handlers
}: { message: Message; own: boolean } & Omit<Props, "run">) => {
  // In a confidential channel: the text as opened here; what leaves the chat (a task) is told
  // only that there was a message.
  const message = useOpened(stored);
  const sealedUrls = useSealedUrls(message.files, Boolean(message.sealed));
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState(false);
  const opener = useId();
  const phone = useMediaQuery("(max-width: 767px)");
  const actions = useActions(message, stored, own, {
    ...handlers,
    onReply,
    onEdit: () => setEditing(true),
  });
  const hasActions = Object.values(actions).some(Boolean);
  const press = useLongPress(() => {
    navigator.vibrate?.(10);
    setSheet(true);
  });
  // Armed only where it opens the sheet: elsewhere (a tablet, the field while editing) the long
  // press stays the browser's (select, paste, a link's menu) and a slow tap stays a tap.
  const pressable = phone && !editing && hasActions;
  return (
    <>
      <ContextMenu
        label={m.chat_message_actions()}
        menu={editing || !hasActions ? null : <MessageItems actions={actions} />}
        // A file or a photo in it keeps the browser's menu (save), a web link has its own
        // (link-menu.tsx).
        keep="a[href], img"
      >
        <div
          data-message={message.id}
          {...(pressable ? press.handlers : {})}
          // The click that ends a long press would also follow a link or play a voice message.
          onClickCapture={(event) => {
            if (!press.consumeClick()) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          className={cn(
            // Not wider than a comfortable line: a long text wraps instead of spanning the screen.
            "group relative flex max-w-[85%] flex-col gap-1.5 rounded-xl transition-colors duration-700 hover:duration-100 md:max-w-[min(42rem,80%)]",
            // A long press picks the message, not a word of it (copying is in the sheet).
            "max-md:select-none max-md:[-webkit-touch-callout:none]",
            own ? "items-end" : "items-start",
            editing && "w-full",
            highlight === message.id && "bg-accent/10",
            sheet && "bg-hover",
            isPending(message) && "opacity-60",
          )}
        >
          {message.parentId && onReply ? (
            <ThreadNote parent={parentOf?.(message.parentId)} onOpen={() => onReply(message)} />
          ) : null}
          {editing ? (
            <EditField
              message={message}
              people={people}
              onCancel={() => setEditing(false)}
              onSave={(text, mentions) => {
                handlers.onEdit(message, text, mentions);
                setEditing(false);
              }}
            />
          ) : (
            <Body message={message} own={own} me={me} people={people} />
          )}
          {message.alsoInChannel && !onReply ? (
            <span className="text-[12px] text-muted">{m.chat_also_in_channel_note()}</span>
          ) : null}
          {message.sealed === "invalid" ? <ForgedNote /> : null}
          <MessageFiles files={message.files} urls={message.sealed ? sealedUrls : undefined} />
          {message.cards.map((card) => (
            <MessageCard key={`${card.kind}-${card.ref}`} card={card} />
          ))}
          <ReactionBar
            message={message}
            me={me}
            nameOf={nameOf}
            onReact={(emoji) => handlers.onReact(message, emoji)}
          />
          {message.replies && onReply ? (
            <RepliesLine
              message={message}
              nameOf={nameOf}
              fresh={hasNewReplies(message, me, readUpTo)}
              onOpen={() => onReply(message)}
            />
          ) : null}
          <MadeTasks messageId={message.id} />
          {editing || !hasActions ? null : (
            <>
              <HoverBar actions={actions} side={own ? "end" : "start"} />
              {/* Am Handy das Blatt ohne langen Druck: für Screenreader, und für die Tastatur im
                schmalen Fenster (starker Zoom) sichtbar, sobald sie hier steht. */}
              <button
                type="button"
                id={opener}
                aria-label={m.chat_message_actions()}
                onClick={() => setSheet(true)}
                className={cn(
                  "sr-only rounded-lg border border-border bg-bg text-muted shadow-sm focus-visible:not-sr-only focus-visible:absolute focus-visible:-top-4 focus-visible:z-10 focus-visible:p-1.5 md:hidden",
                  own ? "right-1" : "left-1",
                )}
              >
                <Ellipsis size={16} />
              </button>
            </>
          )}
        </div>
      </ContextMenu>
      {/* Beside the message, not in it: React passes the sheet's events up to its parents, and a
        slow tap on a choice would be the message's long press. */}
      {pressable ? (
        <ActionSheet open={sheet} onOpenChange={setSheet} actions={actions} opener={opener} />
      ) : null}
    </>
  );
};

export const Run = ({ run, ...rest }: Props) => {
  const { nameOf } = rest;
  const own = run.authorId === rest.me;
  const name = nameOf(run.authorId);
  return (
    <li className={cn("flex gap-3", own && "justify-end")}>
      {own ? null : (
        <ColleagueAvatar
          id={run.authorId}
          name={name}
          size={36}
          className="hidden md:inline-flex"
        />
      )}
      <div className={cn("flex min-w-0 flex-1 flex-col gap-1", own ? "items-end" : "items-start")}>
        <span className="text-[12px] text-muted md:text-[13px]">
          {own ? null : (
            <>
              <span className="font-medium text-fg">{firstName(name)}</span>
              {" · "}
            </>
          )}
          <time dateTime={run.createdAt} className="md:font-mono md:text-[12px]">
            {time(run.createdAt)}
          </time>
        </span>
        {run.messages.map((message) => (
          <Item key={shownKey(message)} message={message} own={own} {...rest} />
        ))}
      </div>
    </li>
  );
};
