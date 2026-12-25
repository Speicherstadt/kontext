/** „Verpasste Anrufe“: wer angerufen hat, auf welcher Leitung, ob eine Nachricht da ist. */
import { Link } from "@tanstack/react-router";
import { PhoneMissed } from "lucide-react";
import { listDate } from "@/lib/format";
import { type PhoneCall, readableNumber } from "@/lib/phone";
import { TILE_ROWS } from "@/lib/start-day";
import { m } from "@/paraglide/messages";
import { soundLength } from "../../../server/model/phone-sounds";
import { useCallerName } from "../phone/use-caller";
import { ROW, RowIcon, RowText, type SourceState, Tile } from "./tile";

const LOADED: SourceState = { isPending: false, noAnswer: false };

const CallRow = ({ call, now }: { call: PhoneCall; now: Date }) => {
  const caller = useCallerName(call.remote);
  const facts = [
    caller.contact ? readableNumber(call.remote) : "",
    call.line ?? "",
    call.topic ?? "",
    call.voicemailSeconds ? m.phone_voicemail({ length: soundLength(call.voicemailSeconds) }) : "",
  ].filter(Boolean);
  return (
    <li>
      <Link to="/phone" search={{ calls: "missed", call: call.id }} className={ROW}>
        <RowIcon>
          <PhoneMissed size={16} aria-hidden="true" className="mt-0.5 text-danger" />
        </RowIcon>
        <RowText>
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate font-medium">{caller.name}</span>
            <span className="shrink-0 font-mono text-[12px] text-muted">
              {listDate(call.startedAt, now)}
            </span>
          </span>
          {facts.length ? (
            <span className="truncate text-[13px] text-muted">{facts.join(" · ")}</span>
          ) : null}
        </RowText>
      </Link>
    </li>
  );
};

export const CallTile = ({ calls, now }: { calls: PhoneCall[]; now: Date }) => (
  <Tile
    title={m.start_calls()}
    count={calls.length}
    all={{ to: "/phone", search: { calls: "missed" } }}
    // Die Kachel gibt es erst, wenn das Telefon geantwortet hat.
    state={LOADED}
    empty={m.start_calls_empty()}
  >
    {calls.slice(0, TILE_ROWS).map((call) => (
      <CallRow key={call.id} call={call} now={now} />
    ))}
  </Tile>
);
