/** „Chat“: Unterhaltungen mit Ungelesenem, die mit einer Erwähnung zuerst. */
import { Link } from "@tanstack/react-router";
import { useChatNames } from "@/chat-core/use-chat-names";
import { FROM_PARENT } from "@/components/use-back";
import { type ChannelSummary, totalUnread } from "@/lib/chat";
import { TILE_ROWS } from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { Badge, ChannelIcon, lastLine, PersonIcon, Sealed } from "../chat/channel-parts";
import { Tile, type TileState } from "./tile";
import { ROW, RowEnd, RowIcon, RowMain, RowName, RowText } from "./tile-row";

export const ChatTile = ({
  channels,
  online,
  state,
}: {
  channels: ChannelSummary[];
  online: string[];
  state: TileState;
}) => {
  const { me, nameOf, titleOf } = useChatNames();
  return (
    <Tile
      id="chat"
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
                  <span className="mt-0.5 text-muted md:mt-0">
                    <ChannelIcon channel={channel} size={16} />
                  </span>
                )}
              </RowIcon>
              <RowText className="items-center">
                <RowName className="flex items-center gap-2">
                  <span className="min-w-0 truncate font-semibold">{titleOf(channel)}</span>
                  <Sealed channel={channel} />
                </RowName>
                <RowMain className="truncate text-[13px] text-muted">
                  {lastLine(channel, me, nameOf)}
                </RowMain>
                <RowEnd className="items-center">
                  {channel.mentions > 0 ? (
                    <span className="text-[12px] font-medium text-accent-ink">
                      {m.start_mentioned()}
                    </span>
                  ) : null}
                  <Badge channel={channel} />
                </RowEnd>
              </RowText>
            </Link>
          </li>
        );
      })}
    </Tile>
  );
};
