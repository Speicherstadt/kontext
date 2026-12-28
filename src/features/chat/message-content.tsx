/** What a message holds: its text or what stands for it, its files and cards, with the bar beside. */
import { CallLine } from "@/features/calls/call-line";
import type { Person } from "@/lib/chat";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { SealedLine, type Shown, useSealedUrls } from "./confidential";
import { EditField } from "./edit-field";
import { HoverBar, SheetButton } from "./message-actions";
import { MessageCard } from "./message-card";
import { MessageFiles } from "./message-files";
import type { MessageActions } from "./message-menu";
import { MessageText } from "./message-text";
import type { ShownEmojis } from "./reactions";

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

/**
 * What the message holds, and the bar beside it. A box of its own: what stands below it (reactions,
 * answers, tasks) may be wider and would push the bar away from the bubble.
 */
export const MessageContent = ({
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
        // While editing, the browser's menu is for the text field only: a photo keeps its own, just
        // without what is for the message.
        actions={actions && editing ? {} : actions}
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
