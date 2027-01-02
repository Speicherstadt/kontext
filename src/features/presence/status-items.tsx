/** The own status in the menu under one's avatar: reachable, Bitte nicht stören or away, for how long. */
import { BellOff, Check, CircleCheck, Clock } from "lucide-react";
import type { ReactNode } from "react";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { useMe } from "@/directory/queries";
import { presenceText, type StatusMode, statusChoices } from "@/lib/presence";
import { m } from "@/paraglide/messages";
import { useOwnStatus, usePresence } from "./queries";

const StatusSub = ({
  icon,
  label,
  chosen,
  onPick,
}: {
  icon: ReactNode;
  label: string;
  chosen: boolean;
  onPick: (until: string | null) => void;
}) => (
  <MenuSub>
    <MenuSubTrigger aria-current={chosen || undefined}>
      {icon} <span className="flex-1">{label}</span>
      {chosen ? <Check size={16} /> : null}
    </MenuSubTrigger>
    <MenuSubContent aria-label={label}>
      {statusChoices(new Date()).map((choice) => (
        <MenuItem key={choice.label} onSelect={() => onPick(choice.until?.toISOString() ?? null)}>
          {choice.label}
        </MenuItem>
      ))}
    </MenuSubContent>
  </MenuSub>
);

export const StatusItems = () => {
  const { status, change } = useOwnStatus();
  const presence = usePresence(useMe());
  // Not known, e.g. without a network: nothing to change either.
  if (!presence) return null;
  const pick = (mode: StatusMode) => (until: string | null) => void change(mode, until);
  return (
    <>
      <MenuLabel>{m.presence_own({ status: presenceText(presence, new Date()) })}</MenuLabel>
      <MenuItem
        aria-current={status.mode === "available" || undefined}
        onSelect={() => void change("available")}
      >
        <CircleCheck size={16} /> {m.presence_available()}
        {status.mode === "available" ? <Check size={16} className="ml-auto" /> : null}
      </MenuItem>
      <StatusSub
        icon={<BellOff size={16} />}
        label={m.presence_dnd()}
        chosen={status.mode === "dnd"}
        onPick={pick("dnd")}
      />
      <StatusSub
        icon={<Clock size={16} />}
        label={m.presence_away()}
        chosen={status.mode === "away"}
        onPick={pick("away")}
      />
      <MenuSeparator />
    </>
  );
};
