/**
 * The sign on an avatar that says whether someone can be reached. Every state has a shape of its
 * own, so it is not told by colour alone.
 */
import { Clock, Minus, Phone, Smartphone } from "lucide-react";
import { cn } from "@/lib/cn";
import { type Presence, presenceText } from "@/lib/presence";

const ICONS = {
  call: { Icon: Phone, tone: "bg-danger text-bg" },
  dnd: { Icon: Minus, tone: "bg-danger text-bg" },
  away: { Icon: Clock, tone: "bg-warn text-bg" },
  mobile: { Icon: Smartphone, tone: "bg-bg text-muted" },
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
  if (presence.kind === "online" || presence.kind === "offline") {
    return (
      <span {...label} className="absolute -right-0.5 -bottom-0.5 rounded-full bg-bg p-0.5">
        <span
          className={cn(
            "block size-2 rounded-full",
            presence.kind === "online"
              ? "bg-success forced-colors:bg-[CanvasText]"
              : "border-2 border-muted",
          )}
        />
      </span>
    );
  }
  const { Icon, tone } = ICONS[presence.kind];
  return (
    <span
      {...label}
      className={cn(
        "absolute flex items-center justify-center rounded-full border-bg",
        small ? "-right-1.5 -bottom-1.5 size-3.5 border" : "-right-1 -bottom-1 size-4 border-2",
        tone,
      )}
    >
      <Icon size={10} aria-hidden="true" />
    </span>
  );
};
