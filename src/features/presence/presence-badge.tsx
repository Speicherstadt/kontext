/**
 * The sign on an avatar that says whether someone can be reached. Every state has a shape of its
 * own, so it is not told by colour alone.
 */
import { Clock, Minus, Phone, Smartphone } from "lucide-react";
import { cn } from "@/lib/cn";
import { type Presence, presenceText } from "@/lib/presence";

/** All the same size (12 px) and in the same place; only the phone has no disc. */
const SIGNS = {
  online: { Icon: null, tone: "bg-success forced-colors:bg-[CanvasText]" },
  offline: { Icon: null, tone: "border-2 border-muted" },
  call: { Icon: Phone, tone: "bg-danger text-bg" },
  dnd: { Icon: Minus, tone: "bg-danger text-bg" },
  away: { Icon: Clock, tone: "bg-warn text-bg" },
  mobile: { Icon: Smartphone, tone: "text-muted" },
} as const;

export const PresenceBadge = ({
  presence,
  silent = false,
  small = false,
}: {
  presence: Presence | null;
  /** The text stands beside it, or it repeats with every message: not read out. */
  silent?: boolean;
  /** On a small avatar: further out, so the initials stay readable. */
  small?: boolean;
}) => {
  if (!presence) return null;
  const text = presenceText(presence, new Date());
  const label = silent
    ? ({ "aria-hidden": true, title: text } as const)
    : ({ role: "img", "aria-label": text, title: text } as const);
  const { Icon, tone } = SIGNS[presence.kind];
  return (
    <span
      {...label}
      className={cn(
        "absolute flex items-center justify-center rounded-full border-bg bg-bg",
        small ? "-right-1.5 -bottom-1.5 size-3.5 border" : "-right-1 -bottom-1 size-4 border-2",
      )}
    >
      <span className={cn("flex size-full items-center justify-center rounded-full", tone)}>
        {Icon ? <Icon size={10} aria-hidden="true" /> : null}
      </span>
    </span>
  );
};
