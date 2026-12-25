/**
 * Searching the chat: messages in all channels one sees, the latest first; a hit leads to the
 * message in its channel.
 */
import { Link } from "@tanstack/react-router";
import { useDeferredValue } from "react";
import { useChannels, useChatSearch } from "@/chat-core/queries";
import { useChatNames } from "@/chat-core/use-chat-names";
import { Highlighted } from "@/components/highlighted";
import { EmptyText } from "@/components/needs-network";
import { firstName, shortTime, snippet } from "@/lib/chat";
import { messageSummary } from "@/lib/chat-cards";
import { m } from "@/paraglide/messages";

export const ChatSearchResults = ({ words, onPick }: { words: string; onPick?: () => void }) => {
  const query = useDeferredValue(words.trim());
  const { data: hits = [], isFetching } = useChatSearch(query);
  const { channels } = useChannels();
  const { nameOf, titleOf } = useChatNames();
  const terms = [query];
  if (query.length < 2) {
    return <p className="m-0 px-2.5 py-3 text-[13px] text-muted">{m.chat_search_more()}</p>;
  }
  return (
    <ul aria-label={m.chat_search_hits()} className="m-0 flex list-none flex-col gap-px p-0">
      {hits.length === 0 && !isFetching ? (
        <li className="px-2.5 py-3 text-[13px] text-muted">
          <EmptyText text={m.chat_search_none()} />
        </li>
      ) : null}
      {hits.map((message) => {
        const channel = channels.find((c) => c.id === message.channelId);
        const where = channel
          ? `${channel.kind === "channel" || channel.kind === "team" ? "#" : ""}${titleOf(channel)}`
          : "";
        return (
          <li key={message.id}>
            <Link
              to="/chat"
              search={
                message.parentId
                  ? {
                      channel: message.channelId,
                      message: message.parentId,
                      thread: message.parentId,
                    }
                  : { channel: message.channelId, message: message.id }
              }
              onClick={onPick}
              className="flex flex-col gap-0.5 rounded-lg px-2.5 py-2 text-fg no-underline hover:bg-hover"
            >
              <span className="flex items-baseline gap-2 text-[12px] text-muted">
                <span className="flex-1 truncate">
                  <span className="font-medium text-fg">{firstName(nameOf(message.authorId))}</span>
                  {where ? ` · ${where}` : ""}
                </span>
                <span className="font-mono">{shortTime(message.createdAt)}</span>
              </span>
              <span className="line-clamp-2 text-[13px]">
                <Highlighted text={snippet(messageSummary(message), query)} terms={terms} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
};
