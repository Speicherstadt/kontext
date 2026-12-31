/** „Verpasste Anrufe“: wer angerufen hat, auf welcher Leitung, ob eine Nachricht da ist. */
import { Link } from "@tanstack/react-router";
import { PhoneMissed } from "lucide-react";
import { cn } from "@/lib/cn";
import { listDate } from "@/lib/format";
import { type PhoneCall, readableNumber } from "@/lib/phone";
import { TILE_ROWS } from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { soundLength } from "../../../server/model/phone-sounds";
import { useCallerName } from "../phone/use-caller";
import { Tile, type TileState } from "./tile";
import { ROW, RowEnd, RowIcon, RowMain, RowName, RowText, RowTime } from "./tile-row";

const CallRow = ({ call, now }: { call: PhoneCall; now: Date }) => {
  const caller = useCallerName(call.remote);
  const number = caller.contact ? readableNumber(call.remote) : "";
  const about = [
    call.line ?? "",
    call.topic ?? "",
    call.voicemailSeconds ? m.phone_voicemail({ length: soundLength(call.voicemailSeconds) }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <Link to="/phone" search={{ calls: "missed", call: call.id }} className={ROW}>
        <RowIcon>
          <PhoneMissed size={16} aria-hidden="true" className="mt-0.5 text-danger md:mt-0" />
        </RowIcon>
        <RowText>
          <RowName className="font-medium">{caller.name}</RowName>
          <RowMain
            className={cn(
              "truncate text-[13px] text-muted md:flex md:gap-4",
              !number && !about && "hidden",
            )}
          >
            <span className="md:w-32 md:shrink-0 md:truncate">{number}</span>
            {number && about ? <span className="md:hidden"> · </span> : null}
            <span className="md:min-w-0 md:truncate">{about}</span>
          </RowMain>
          <RowEnd>
            <RowTime>{listDate(call.startedAt, now)}</RowTime>
          </RowEnd>
        </RowText>
      </Link>
    </li>
  );
};

export const CallTile = ({
  calls,
  now,
  state,
}: {
  calls: PhoneCall[];
  now: Date;
  state: TileState;
}) => (
  <Tile
    id="calls"
    title={m.start_calls()}
    count={calls.length}
    all={{ to: "/phone", search: { calls: "missed" } }}
    state={state}
    empty={m.start_calls_empty()}
  >
    {calls.slice(0, TILE_ROWS).map((call) => (
      <CallRow key={call.id} call={call} now={now} />
    ))}
  </Tile>
);
