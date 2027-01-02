/**
 * One's own status with an exact time, on the Telefon page and in the phone's sheet: reachable,
 * Bitte nicht stören (nothing rings, the desk phone stays quiet) or away. Colleagues see it, and the
 * others ring instead. The menu under one's avatar sets the same from everywhere (status-items.tsx).
 */
import { BellOff, CircleCheck, Clock } from "lucide-react";
import { useState } from "react";
import { DateTimeInput } from "@/components/ui/date-time-input";
import { Select } from "@/components/ui/select";
import { fromLocal, toLocal } from "@/lib/jscalendar";
import type { StatusMode } from "@/lib/presence";
import { m } from "@/paraglide/messages";
import { useOwnStatus } from "./queries";

/** Until when; an end that is over stays in the field and is not sent: it would end the status. */
const UntilField = ({
  until,
  onPick,
}: {
  until: string | null;
  onPick: (until: string | null) => void;
}) => {
  const [typed, setTyped] = useState<string | null>(null);
  // Chosen elsewhere meanwhile, or the server refused: that counts, not what was typed.
  const [known, setKnown] = useState(until);
  if (known !== until) {
    setKnown(until);
    setTyped(null);
  }
  const now = new Date();
  const endOf = (value: string) => (value ? fromLocal(`${value}:00`) : null);
  const isOver = (end: Date | null) => end !== null && end.getTime() <= now.getTime();
  const change = (value: string) => {
    setTyped(value);
    const end = endOf(value);
    if (!isOver(end)) onPick(end?.toISOString() ?? null);
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-muted">{m.presence_until()}</span>
      <DateTimeInput
        aria-label={m.presence_until()}
        value={typed ?? (until ? toLocal(new Date(until)).slice(0, 16) : "")}
        min={toLocal(now).slice(0, 10)}
        onChange={change}
      />
      {typed && isOver(endOf(typed)) ? (
        <span role="alert" className="text-[12px] text-danger">
          {m.presence_over()}
        </span>
      ) : null}
    </span>
  );
};

export const StatusForm = () => {
  const { status, change } = useOwnStatus();
  return (
    <div className="flex flex-wrap items-center gap-2 text-[14px]">
      <Select
        aria-label={m.presence()}
        value={status.mode}
        onValueChange={(mode: StatusMode) => void change(mode, status.until)}
        options={[
          { value: "available", label: m.presence_available(), icon: <CircleCheck size={16} /> },
          { value: "dnd", label: m.presence_dnd(), icon: <BellOff size={16} /> },
          { value: "away", label: m.presence_away(), icon: <Clock size={16} /> },
        ]}
        className="w-auto"
      />
      {status.mode === "available" ? null : (
        <UntilField until={status.until} onPick={(until) => void change(status.mode, until)} />
      )}
    </div>
  );
};
