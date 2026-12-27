/**
 * Messages of one person close together, as bubbles: one's own on the right in the accent tint,
 * the others' on the left under their name (on a desktop with the avatar). Each message shows its
 * text, photos, files and cards, the tasks made from it, its reactions and answers, and its
 * actions.
 */
import { ListChecks } from "lucide-react";
import { useId, useState } from "react";
import { isPending, shownKey } from "@/chat-core/queries";
import { ContextMenu } from "@/components/ui/context-menu";
import { useLongPress } from "@/components/use-long-press";
import { useMediaQuery } from "@/components/use-media-query";
import { CallLine } from "@/features/calls/call-line";
import { ItemLink } from "@/features/links/item-link";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
import { useStatusLabel, useTasks } from "@/features/tasks/queries";
import { firstName, type Message, type MessageRun, type Person } from "@/lib/chat";
import { tasksOfMessage } from "@/lib/chat-cards";
import { hasNewReplies } from "@/lib/chat-threads";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";
import { ForgedNote, SealedLine, type Shown, useOpened, useSealedUrls } from "./confidential";
import { EditField } from "./edit-field";
import { ActionSheet, HoverBar, SheetButton, useCopyText } from "./message-actions";
import { MessageCard } from "./message-card";
import { MessageFiles } from "./message-files";
import { type MessageActions, MessageItems } from "./message-menu";
import { MessageText } from "./message-text";
import { ReactionBar, type ShownEmojis } from "./reactions";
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
    onMoreEmojis,
    me,
  }: Pick<Props, "onMakeTask" | "onDelete" | "onReact" | "onReply" | "me"> & {
    onEdit: () => void;
    onMoreEmojis: () => void;
  },
): MessageActions => {
  const copy = useCopyText();
  if (isPending(message) || message.deleted) return {};
  const reacts = !message.call;
  return {
    onReact: reacts ? (emoji) => onReact(message, emoji) : undefined,
    reacted: message.reactions.filter((r) => r.members.includes(me)).map((r) => r.emoji),
    onMoreEmojis: reacts ? onMoreEmojis : undefined,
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

/**
 * What the message holds, and the bar beside it. A box of its own: what stands below it (reactions,
 * answers, tasks) may be wider and would push the bar away from the bubble.
 */
const Content = ({
  message,
  own,
  me,
  people,
  actions,
  editing,
  onEdited,
  emojis,
  onEmojis,
  opener,
  onSheet,
}: {
  message: Shown;
  own: boolean;
  me: string;
  people: Person[];
  /** None while it is being sent or after it was deleted. */
  actions?: MessageActions;
  editing: boolean;
  /** Without a text: left as it was. */
  onEdited: (text?: string, mentions?: string[]) => void;
  emojis: ShownEmojis;
  onEmojis: (shown: ShownEmojis) => void;
  opener: string;
  onSheet: () => void;
}) => {
  const sealedUrls = useSealedUrls(message.files, Boolean(message.sealed));
  return (
    <div
      className={cn(
        "relative flex max-w-full flex-col gap-1.5",
        own ? "items-end" : "items-start",
        editing && "w-full",
      )}
    >
      {editing ? (
        <EditField
          message={message}
          people={people}
          onCancel={() => onEdited()}
          onSave={onEdited}
        />
      ) : (
        <Body message={message} own={own} me={me} people={people} />
      )}
      <MessageFiles
        files={message.files}
        urls={message.sealed ? sealedUrls : undefined}
        actions={actions}
      />
      {message.cards.map((card) => (
        <MessageCard key={`${card.kind}-${card.ref}`} card={card} />
      ))}
      {actions && !editing ? (
        <>
          <HoverBar
            actions={actions}
            side={own ? "end" : "start"}
            emojis={emojis}
            onEmojis={onEmojis}
            opener={opener}
          />
          <SheetButton id={opener} own={own} onOpen={onSheet} />
        </>
      ) : null}
    </div>
  );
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
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [emojis, setEmojis] = useState<ShownEmojis>(null);
  const opener = useId();
  const phone = useMediaQuery("(max-width: 767px)");
  const actions = useActions(message, stored, own, {
    ...handlers,
    me,
    onReply,
    onEdit: () => setEditing(true),
    onMoreEmojis: () => setEmojis("all"),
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
        // A file in it keeps the browser's menu (save), a web link has its own (link-menu.tsx), a
        // photo too (message-files.tsx).
        keep="a[href]"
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
            // On the desktop at least two buttons of the bar fit beside it (message-actions.tsx).
            "group relative flex max-w-[85%] flex-col gap-1.5 rounded-xl transition-colors duration-700 hover:duration-100 md:max-w-[min(42rem,80%,100%-4.75rem)]",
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
          <Content
            message={message}
            own={own}
            me={me}
            people={people}
            actions={hasActions ? actions : undefined}
            editing={editing}
            onEdited={(text, mentions) => {
              if (text !== undefined) handlers.onEdit(message, text, mentions ?? []);
              setEditing(false);
            }}
            emojis={emojis}
            onEmojis={setEmojis}
            opener={opener}
            onSheet={() => setSheet(true)}
          />
          {message.alsoInChannel && !onReply ? (
            <span className="text-[12px] text-muted">{m.chat_also_in_channel_note()}</span>
          ) : null}
          {message.sealed === "invalid" ? <ForgedNote /> : null}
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
      <div
        className={cn(
          "@container flex min-w-0 flex-1 flex-col gap-1",
          own ? "items-end" : "items-start",
        )}
      >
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
