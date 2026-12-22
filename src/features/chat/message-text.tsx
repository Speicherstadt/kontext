/**
 * A message's text: line breaks kept, links clickable, mentions highlighted (the own one more).
 * A message marked `markdown` also shows strong text, emphasis and lists (formatted-text.tsx).
 * Reads the same in both bubbles (`--bubble`, `--bubble-own`): the ink keeps 4.5:1 on either.
 */

import { ForeignLink } from "@/components/foreign-link";
import { type Message, type Person, segments } from "@/lib/chat";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { FormattedText } from "./formatted-text";

export const MessageText = ({
  message,
  people,
  me,
}: {
  message: Message;
  people: Person[];
  me: string;
}) => {
  const mentioned = people.filter((person) => message.mentions.includes(person.id));
  // Messages sent with the formatter carry the mark; older ones show as typed, as before.
  if (message.format === "markdown") {
    return <FormattedText message={message} mentioned={mentioned} me={me} />;
  }
  return (
    <p className="m-0 text-[16px] leading-[1.5] break-words whitespace-pre-wrap md:text-[14px]">
      {segments(message.text, mentioned).map((part, index) => {
        const key = `${index}-${part.kind}`;
        if (part.kind === "link") {
          return (
            <ForeignLink key={key} href={part.href} className="text-accent-ink hover:underline">
              {part.text}
            </ForeignLink>
          );
        }
        if (part.kind === "mention") {
          return (
            <span
              key={key}
              className={cn(
                "rounded px-0.5 font-medium",
                part.id === me ? "bg-accent-fill text-white" : "bg-accent/10 text-accent-ink",
              )}
            >
              {part.text}
            </span>
          );
        }
        return <span key={key}>{part.text}</span>;
      })}
      {message.editedAt ? <span className="text-[11px] text-muted"> {m.chat_edited()}</span> : null}
    </p>
  );
};
