/**
 * The text of a message marked `markdown` (src/lib/chat-format.ts): bold, emphasis, lists, links and
 * mentions. No HTML from the sender reaches the page: the parts are text, and a link is only one
 * for http, https and mailto, checked like one in a mail (foreign-link.tsx). Reads the same in both
 * bubbles as message-text.tsx does.
 */

import type { ReactNode } from "react";
import { ForeignLink } from "@/components/foreign-link";
import { type Message, mentionTokens, type Person } from "@/lib/chat";
import { type FormatBlock, formatChatText, type InlinePart } from "@/lib/chat-format";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

const Part = ({ part, me }: { part: InlinePart; me: string }) => {
  if (part.kind === "link") {
    return (
      // The label may say anything; the title shows where the link really goes.
      <ForeignLink href={part.href} title={part.href} className="text-accent-ink hover:underline">
        {part.text}
      </ForeignLink>
    );
  }
  if (part.kind === "mention") {
    return (
      <span
        className={cn(
          "rounded px-0.5 font-medium",
          part.id === me ? "bg-accent-fill text-white" : "bg-accent/10 text-accent-ink",
        )}
      >
        {part.text}
      </span>
    );
  }
  return <>{part.text}</>;
};

const textLength = (parts: InlinePart[]) => parts.reduce((sum, part) => sum + part.text.length, 0);

/** Ein Schlüssel je Eintrag: wo er im Text beginnt; der kehrt nie wieder, eine Position schon. */
const keyed = <T,>(items: T[], size: (item: T) => number) => {
  // Laufende Summe in einem Durchgang: Die Anfänge wachsen mit push, ein Kopieren je Schritt wäre
  // bei langen Nachrichten quadratisch.
  const starts = items.reduce(
    (sums, item) => {
      sums.push(sums.at(-1)! + size(item) + 1);
      return sums;
    },
    [0],
  );
  return items.map((item, index) => ({ key: starts[index]!, item }));
};

/** Neighbours with the same value of `by` together, so a bold stretch is one <strong>. */
const runs = (parts: InlinePart[], by: (part: InlinePart) => boolean) => {
  const groups: { on: boolean; parts: InlinePart[] }[] = [];
  for (const part of parts) {
    const last = groups.at(-1);
    if (last && last.on === by(part)) last.parts.push(part);
    else groups.push({ on: by(part), parts: [part] });
  }
  return keyed(groups, (group) => textLength(group.parts));
};

/** One line: a stretch marked strong is a <strong>, one marked as emphasis inside it an <em>. */
const Line = ({ parts, me }: { parts: InlinePart[]; me: string }) =>
  runs(parts, (part) => part.bold).map(({ key: boldKey, item: bold }) => {
    const inner = runs(bold.parts, (part) => part.italic).map(
      ({ key: emphasisKey, item: emphasis }) => {
        const content = keyed(emphasis.parts, (part) => part.text.length).map(({ key, item }) => (
          <Part key={key} part={item} me={me} />
        ));
        return emphasis.on ? <em key={emphasisKey}>{content}</em> : content;
      },
    );
    return bold.on ? <strong key={boldKey}>{inner}</strong> : inner;
  });

const Block = ({ block, me, note }: { block: FormatBlock; me: string; note: ReactNode }) =>
  block.kind === "list" ? (
    <ul className="m-0 list-disc space-y-0.5 pl-5">
      {keyed(block.items, textLength).map(({ key, item }) => (
        <li key={key}>
          <Line parts={item} me={me} />
        </li>
      ))}
    </ul>
  ) : (
    <p className="m-0 whitespace-pre-wrap">
      {keyed(block.lines, textLength).map(({ key, item }, index) => (
        <span key={key}>
          {index ? <br /> : null}
          <Line parts={item} me={me} />
        </span>
      ))}
      {note}
    </p>
  );

const blockLength = (block: FormatBlock) =>
  (block.kind === "list" ? block.items : block.lines).reduce(
    (sum, line) => sum + textLength(line) + 1,
    0,
  );

export const FormattedText = ({
  message,
  mentioned,
  me,
}: {
  message: Message;
  mentioned: Person[];
  me: string;
}) => {
  const blocks = formatChatText(message.text, mentionTokens(mentioned));
  const note = message.editedAt ? (
    <span className="text-[11px] text-muted"> {m.chat_edited()}</span>
  ) : null;
  // The note stands at the end of the last line, as it does for an unformatted message.
  const inLast = blocks.at(-1)?.kind === "paragraph";
  return (
    <div className="m-0 flex flex-col gap-1 text-[16px] leading-[1.5] break-words md:text-[14px]">
      {keyed(blocks, blockLength).map(({ key, item }, index) => (
        <Block
          key={key}
          block={item}
          me={me}
          note={inLast && index === blocks.length - 1 ? note : null}
        />
      ))}
      {inLast ? null : note}
    </div>
  );
};
