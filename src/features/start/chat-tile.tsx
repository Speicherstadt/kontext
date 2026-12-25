/** „Chat“: Unterhaltungen mit Ungelesenem, die mit einer Erwähnung zuerst. */
import { Link } from "@tanstack/react-router";
import { useChatNames } from "@/chat-core/use-chat-names";
import { FROM_PARENT } from "@/components/use-back";
import { type ChannelSummary, totalUnread } from "@/lib/chat";
import { TILE_ROWS } from "@/lib/start-day";
import { m } from "@/paraglide/messages";
import { Badge, ChannelIcon, lastLine, PersonIcon, Sealed } from "../chat/channel-parts";
import { ROW, RowIcon, RowText, type SourceState, Tile } from "./tile";

export const ChatTile = ({
  channels,
  online,
  state,
}: {
  channels: ChannelSummary[];
  online: string[];
  state: SourceState;
}) => {
  const { me, nameOf, titleOf } = useChatNames();
  return (
    <Tile
      title={m.nav_chat()}
      count={totalUnread(channels)}
      all={{ to: "/chat" }}
      state={state}
      empty={m.start_chat_empty()}
    >
      {channels.slice(0, TILE_ROWS).map((channel) => {
        const other = channel.members.find((member) => member !== me) ?? me;
        return (
          <li key={channel.id}>
            <Link to="/chat" search={{ channel: channel.id }} state={FROM_PARENT} className={ROW}>
              <RowIcon>
                {channel.kind === "direct" ? (
                  <PersonIcon
                    id={other}
                    name={nameOf(other)}
                    online={online.includes(other)}
                    size={28}
                  />
                ) : (
                  <span className="mt-0.5 text-muted">
                    <ChannelIcon channel={channel} size={16} />
                  </span>
                )}
              </RowIcon>
              <RowText>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 truncate font-semibold">{titleOf(channel)}</span>
                  <Sealed channel={channel} />
                  <span className="flex-1" />
                  {channel.mentions > 0 ? (
                    <span className="shrink-0 text-[12px] font-medium text-accent-ink">
                      {m.start_mentioned()}
                    </span>
                  ) : null}
                  <Badge channel={channel} />
                </span>
                <span className="truncate text-[13px] text-muted">
                  {lastLine(channel, me, nameOf)}
                </span>
              </RowText>
            </Link>
          </li>
        );
      })}
    </Tile>
  );
};
