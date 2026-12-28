/**
 * One's own status with an exact time, on the Telefon page and in the phone's sheet: reachable, Bitte nicht stören (nothing
 * rings, the desk phone stays quiet) or away. Colleagues see it, and the others ring instead. The
 * menu under one's avatar sets the same from everywhere (status-items.tsx).
 */
import { BellOff, CircleCheck, Clock } from "lucide-react";
import { DateTimeInput } from "@/components/ui/date-time-input";
import { Select } from "@/components/ui/select";
import type { StatusMode } from "@/lib/presence";
import { m } from "@/paraglide/messages";
import { useOwnStatus } from "./queries";

/** "2026-10-25T17:00" in local time for the input, from an instant. */
const localInput = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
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
        <>
          <span className="text-muted">{m.presence_until()}</span>
          <DateTimeInput
            aria-label={m.presence_until()}
            value={localInput(status.until)}
            onChange={(until) =>
              void change(status.mode, until ? new Date(until).toISOString() : null)
            }
          />
        </>
      )}
    </div>
  );
};
