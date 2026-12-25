/** What a line about a channel is made of, in the chat's lists and on the start page. */
import { AtSign, BellOff, Hash, LockKeyhole, Phone } from "lucide-react";
import { ColleagueAvatar } from "@/features/photos/colleague-avatar";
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

export const PersonIcon = ({
  id,
  name,
  online,
  onPhone = false,
  size,
}: {
  id: string;
  name: string;
  online: boolean;
  /** On the phone right now (telephony): shown instead of "online". */
  onPhone?: boolean;
  size: number;
}) => (
  <span className="relative inline-flex">
    <ColleagueAvatar id={id} name={name} size={size} />
    {onPhone ? (
      <span
        role="img"
        aria-label={m.chat_on_phone()}
        title={m.chat_on_phone()}
        className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full border-2 border-bg bg-danger text-white"
      >
        <Phone size={10} aria-hidden="true" />
      </span>
    ) : online ? (
      <span
        role="img"
        aria-label={m.chat_online()}
        className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-bg bg-success"
      />
    ) : null}
  </span>
);

/** "Sie: Danke dir!", "Anna: Herr Lang ruft an"; in a direct conversation the other without name. */
export const lastLine = (channel: ChannelSummary, me: string, nameOf: (id: string) => string) => {
  if (!channel.last) return "";
  const { authorId, text } = channel.last;
  if (authorId === me) return `${m.chat_you()}: ${text}`;
  return channel.kind === "direct" ? text : `${firstName(nameOf(authorId))}: ${text}`;
};
