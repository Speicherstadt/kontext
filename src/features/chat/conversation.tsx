/**
 * One channel or direct conversation: the history (a list with names on a desktop, bubbles on a
 * phone), a line where the new messages begin, who is writing, and the field to write – with
 * photos and files (also dropped onto the conversation) and cards. What one sees counts as read.
 * A message's thread opens beside it (on a phone instead of it).
 */
import { useNavigate } from "@tanstack/react-router";
import { BellOff, ChevronLeft, Clock, ImageUp, LockKeyhole, Users } from "lucide-react";
import { type DragEvent, useState } from "react";
import { isPending, shownKey, useChannels, useMessages } from "@/chat-core/queries";
import { useChatNames } from "@/chat-core/use-chat-names";
import { ForeignLinkGuard } from "@/components/foreign-link";
import { Button } from "@/components/ui/button";
import { FROM_PARENT, useBack } from "@/components/use-back";
import { useMediaQuery } from "@/components/use-media-query";
import { CallButtons } from "@/features/calls/call-buttons";
import { useShareWith } from "@/features/documents/use-share-with";
import { usePresence } from "@/features/presence/queries";
import { TaskDialog, type TaskStart } from "@/features/tasks/task-dialog";
import { type ChannelSummary, firstName, type Message, readBy, timeline } from "@/lib/chat";
import { taskFromMessage } from "@/lib/chat-cards";
import { newestActivity, retentionText } from "@/lib/chat-threads";
import { cn } from "@/lib/cn";
import { presenceText } from "@/lib/presence";
import { m } from "@/paraglide/messages";
import { useUnlockedKey } from "../pgp/queries";
import { editInput, useChatActions, useDeleteMessage } from "./actions";
import { ChannelMenu } from "./channel-menu";
import { ChangedKeys, ConfidentialUnlock, useSeal } from "./confidential";
import { useKeepScrollPlace, useMarkRead, useShowMessage } from "./conversation-hooks";
import { MessageInput } from "./message-input";
import { Run } from "./message-run";
import { ThreadPanel } from "./thread-panel";
import { useReact } from "./thread-queries";
import { useTyping } from "./typing";
import { useAttachments } from "./use-attachments";

const subtitle = (channel: ChannelSummary, me: string, nameOf: (id: string) => string) => {
  if (channel.kind === "team") return m.chat_team_everyone();
  if (channel.kind === "mailbox") return m.chat_mailbox_everyone();
  const others = channel.members.filter((member) => member !== me);
  return [me, ...others].map((id) => (id === me ? m.chat_you() : firstName(nameOf(id)))).join(", ");
};

/** The other person of a direct conversation between two. */
const partnerOf = (channel: ChannelSummary, me: string) => {
  const others = channel.members.filter((member) => member !== me);
  return channel.kind === "direct" && others.length === 1 ? others[0]! : null;
};

/** Beside their name: "Online", "Abwesend bis 14:30". */
const PresenceLine = ({ id }: { id: string }) => {
  const presence = usePresence(id);
  return presence ? presenceText(presence, new Date()) : null;
};

const Subtitle = (props: {
  channel: ChannelSummary;
  me: string;
  nameOf: (id: string) => string;
}) => {
  const partner = partnerOf(props.channel, props.me);
  return partner ? <PresenceLine id={partner} /> : subtitle(props.channel, props.me, props.nameOf);
};

const typingLine = (names: string[]) =>
  names.length === 1
    ? m.chat_typing_one({ name: names[0]! })
    : m.chat_typing_many({ names: names.join(", ") });

/** Dragged in from the desktop: files, not text or links. */
const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

export const Conversation = ({
  channel,
  messageId,
  threadId,
  onEdit,
}: {
  channel: ChannelSummary;
  /** A message to show, e.g. the one a task was made from. */
  messageId?: string;
  /** The message whose thread is open. */
  threadId?: string;
  onEdit: () => void;
}) => {
  const navigate = useNavigate();
  const back = useBack();
  // A thread opened from here goes back here; another thread takes the open one's place.
  const openThread = (id: string) =>
    void navigate({
      to: "/chat",
      search: { channel: channel.id, thread: id },
      replace: Boolean(threadId),
      state: (current) => (threadId ? { fromParent: current.fromParent } : FROM_PARENT),
    });
  const closeThread = () =>
    back(() => void navigate({ to: "/chat", search: { channel: channel.id }, replace: true }));
  const toList = () => back(() => void navigate({ to: "/chat", search: {}, replace: true }));
  const { retentionDays } = useChannels();
  const { me, people, nameOf, titleOf } = useChatNames();
  const {
    messages,
    reads,
    isPending: loading,
    hasOlder,
    loadOlder,
    loadingOlder,
  } = useMessages(channel.id);
  const actions = useChatActions(me);
  const deleteMessage = useDeleteMessage(actions.remove);
  const shareWith = useShareWith();
  const react = useReact(me);
  const typing = useTyping(channel.id);
  const title = titleOf(channel);
  const desktop = useMediaQuery("(min-width: 768px)");
  const prefix = channel.kind === "direct" ? "" : channel.kind === "mailbox" ? "" : "# ";

  // Where the new messages began when the channel was opened; stays while one reads.
  const [readUpTo] = useState(channel.readAt);

  // Read: the newest message or answer, whenever it is on screen in a visible tab.
  useMarkRead(channel, newestActivity(messages.filter((message) => !isPending(message))), actions);

  const { scroller, atBottom, scrollProps, older } = useKeepScrollPlace(messages.length, loadOlder);
  const highlight = useShowMessage(messageId, {
    scroller,
    atBottom,
    loading,
    canLoadOlder: hasOlder && !loadingOlder,
    older,
  });

  const seal = useSeal(channel);
  const attachments = useAttachments(channel.id, { seal });
  const [dragging, setDragging] = useState(false);
  const [task, setTask] = useState<TaskStart | null>(null);
  const makeTask = (message: Message) => {
    const { title: taskTitle, link } = taskFromMessage(message, `${prefix}${title}`);
    // From the channel of a shared mailbox the task goes on its board, else on one's own.
    setTask({
      title: taskTitle,
      link,
      accountId: channel.kind === "mailbox" ? channel.accountId! : me,
    });
  };

  // In a direct conversation: who has read my last message.
  const mine = [...messages].reverse().find((message) => message.authorId === me);
  const seenBy =
    channel.kind === "direct" && mine && !isPending(mine) && mine === messages.at(-1)
      ? readBy(mine, reads)
      : [];
  const others = channel.members.filter((member) => member !== me);

  const items = timeline(messages, new Date(), { me, readUpTo });
  // Only who is in the conversation can be mentioned; #allgemein and mailboxes have everyone.
  const mentionable =
    channel.kind === "channel" || channel.kind === "direct"
      ? people.filter((person) => channel.members.includes(person.id))
      : people;

  // Confidential: only text, encrypted here, so the key must be open; no files or cards.
  const unlocked = useUnlockedKey();
  const locked = channel.confidential && !unlocked;

  return (
    <div className="flex h-full min-h-0 flex-1">
      <section
        aria-label={title}
        className={cn(
          "relative h-full min-h-0 flex-1 flex-col",
          threadId ? "hidden lg:flex" : "flex",
        )}
        onDragOver={(event) => {
          if (!carriesFiles(event)) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          if (!carriesFiles(event)) return;
          event.preventDefault();
          setDragging(false);
          attachments.addFiles(event.dataTransfer.files);
        }}
      >
        {dragging ? (
          <div className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent bg-bg/90 text-[16px] font-medium text-accent">
            <ImageUp size={32} aria-hidden="true" />
            {m.chat_drop_here({ name: `${prefix}${title}` })}
          </div>
        ) : null}
        <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border px-2 md:gap-3 md:px-5">
          <button
            type="button"
            onClick={toList}
            aria-label={m.chat_back()}
            className="flex size-11 items-center justify-center text-fg md:hidden"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-baseline md:gap-3">
            <h1 className="m-0 truncate text-[16px] font-semibold md:text-[18px]">
              {prefix}
              {title}
            </h1>
            {channel.confidential ? (
              <span className="hidden shrink-0 items-center gap-1 self-center rounded-md bg-accent/10 px-1.5 py-0.5 text-[12px] font-medium text-accent-ink md:flex">
                <LockKeyhole size={12} aria-hidden="true" /> {m.chat_confidential()}
              </span>
            ) : null}
            {channel.muted ? (
              <BellOff
                size={14}
                role="img"
                aria-label={m.chat_muted()}
                className="hidden shrink-0 text-muted md:block"
              />
            ) : null}
            <span className="truncate text-[12px] text-muted">
              <Subtitle channel={channel} me={me} nameOf={nameOf} />
            </span>
          </div>
          <CallButtons channel={channel} />
          {channel.kind === "channel" ? (
            <Button
              variant="ghost"
              size="iconSm"
              aria-label={m.chat_edit()}
              title={m.chat_edit()}
              onClick={onEdit}
            >
              <Users size={16} />
            </Button>
          ) : null}
          <ChannelMenu channel={channel} me={me} title={title} />
        </header>
        {channel.confidential ? <ChangedKeys channel={channel} nameOf={nameOf} /> : null}
        <div
          ref={scroller}
          {...scrollProps}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 py-4 md:px-6"
        >
          {/* Takes the free height while the conversation is short, so its messages sit at the
              input as in a messenger instead of at the top with a gap below. Not justify-end:
              with that, what overflows the top could not be scrolled to. */}
          <div aria-hidden="true" className="grow" />
          {!hasOlder && !loading && retentionDays ? (
            <p className="m-0 flex items-center justify-center gap-1.5 pb-4 text-center text-[12px] text-muted">
              <Clock size={14} aria-hidden="true" />
              {m.chat_kept_for({ time: retentionText(retentionDays) })}
            </p>
          ) : null}
          {hasOlder ? (
            <div className="flex justify-center pb-3">
              <Button variant="ghost" size="sm" disabled={loadingOlder} onClick={older}>
                {m.chat_older()}
              </Button>
            </div>
          ) : null}
          {!loading && messages.length === 0 ? (
            <p className="m-0 py-10 text-center text-[14px] text-muted">{m.chat_empty()}</p>
          ) : null}
          <ol
            aria-label={m.chat_messages()}
            className="m-0 flex list-none flex-col gap-3.5 p-0 md:gap-4"
          >
            {items.map((item) => {
              if (item.kind === "day") {
                return (
                  <li
                    key={item.key}
                    className="flex items-center gap-2.5 text-[12px] text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
                  >
                    {item.label}
                  </li>
                );
              }
              if (item.kind === "new") {
                return (
                  <li
                    key={item.key}
                    className="flex items-center gap-2.5 text-[12px] font-medium text-accent after:h-px after:flex-1 after:bg-accent/40"
                  >
                    {m.chat_new_badge()}
                  </li>
                );
              }
              return (
                <Run
                  key={shownKey(item.messages[0]!)}
                  run={item}
                  me={me}
                  people={people}
                  nameOf={nameOf}
                  highlight={highlight}
                  readUpTo={readUpTo}
                  onMakeTask={makeTask}
                  onReact={react}
                  // An answer shown in the channel leads into its own thread.
                  onReply={(message) => openThread(message.parentId ?? message.id)}
                  parentOf={(id) => messages.find((message) => message.id === id)}
                  onEdit={(message, text, mentions) =>
                    actions.edit.mutate(editInput(message, text, mentions))
                  }
                  onDelete={deleteMessage}
                />
              );
            })}
          </ol>
          {seenBy.length ? (
            <p className="m-0 mt-1 text-right text-[11px] text-muted">
              {others.length === 1
                ? m.chat_seen()
                : m.chat_seen_by({ names: seenBy.map((id) => firstName(nameOf(id))).join(", ") })}
            </p>
          ) : null}
        </div>
        <ForeignLinkGuard root={scroller} />
        <div className="relative shrink-0 border-t border-border px-2.5 pt-2 pb-3 safe-bottom md:border-0 md:px-5 md:pt-0 md:pb-4">
          {/* Over the end of the list rather than in a row of its own: an always reserved row
              left an empty band between the messages and the input. */}
          {typing.length ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-full flex h-6 items-center gap-2 bg-bg/90 px-4 text-[13px] text-muted md:px-6 md:pl-[70px]">
              <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-accent" />
              {typingLine(typing.map((id) => firstName(nameOf(id))))}
            </div>
          ) : null}
          {locked ? (
            <ConfidentialUnlock />
          ) : (
            <MessageInput
              key={channel.id}
              placeholder={
                desktop
                  ? m.chat_placeholder({ name: `${prefix}${title}` })
                  : m.chat_placeholder_short()
              }
              people={mentionable}
              me={me}
              onTyping={() => actions.typing(channel.id)}
              attachments={attachments}
              cards={!channel.confidential}
              onSend={(text, mentions) => {
                atBottom.current = true;
                actions.post.mutate({
                  channelId: channel.id,
                  text,
                  mentions,
                  cards: attachments.cards,
                  files: attachments.files.flatMap((file) =>
                    file.uploaded ? [file.uploaded] : [],
                  ),
                });
                shareWith.channel(channel, attachments.cards);
                attachments.clear();
              }}
            />
          )}
        </div>
      </section>
      {threadId ? (
        <ThreadPanel
          key={threadId}
          channel={channel}
          parentId={threadId}
          title={`${prefix}${title}`}
          onClose={closeThread}
          onMakeTask={makeTask}
        />
      ) : null}
      {task ? <TaskDialog starts={[task]} onClose={() => setTask(null)} /> : null}
    </div>
  );
};
