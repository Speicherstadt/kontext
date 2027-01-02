/** What a line about a channel is made of, in the chat's lists and on the start page. */
import { AtSign, BellOff, Hash, LockKeyhole } from "lucide-react";
import { type ChannelSummary, firstName } from "@/lib/chat";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

export const Badge = ({ channel }: { channel: ChannelSummary }) =>
  channel.muted ? (
    <BellOff size={14} role="img" aria-label={m.chat_muted()} className="shrink-0 text-muted" />
  ) : channel.unread > 0 ? (
    <span
      title={channel.mentions > 0 ? m.chat_mentioned() : undefined}
      className={cn(
        "rounded-full px-1.5 font-mono text-[11px] leading-[18px] text-white",
        channel.mentions > 0 || channel.kind === "direct" ? "bg-accent" : "bg-muted",
      )}
    >
      {channel.unread}
    </span>
  ) : null;

export const ChannelIcon = ({ channel, size }: { channel: ChannelSummary; size: number }) =>
  channel.kind === "mailbox" ? (
    <AtSign size={size} aria-hidden="true" />
  ) : (
    <Hash size={size} aria-hidden="true" />
  );

/** A confidential channel: a small lock after its name. */
export const Sealed = ({ channel }: { channel: ChannelSummary }) =>
  channel.confidential ? (
    <LockKeyhole
      size={12}
      role="img"
      aria-label={m.chat_confidential()}
      className="shrink-0 text-muted"
    />
  ) : null;

/** "Sie: Danke dir!", "Anna: Herr Lang ruft an"; in a direct conversation the other without name. */
export const lastLine = (channel: ChannelSummary, me: string, nameOf: (id: string) => string) => {
  if (!channel.last) return "";
  const { authorId, text } = channel.last;
  if (authorId === me) return `${m.chat_you()}: ${text}`;
  return channel.kind === "direct" ? text : `${firstName(nameOf(authorId))}: ${text}`;
};
