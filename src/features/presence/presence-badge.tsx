/**
 * The sign on an avatar that says whether someone can be reached. Every state has a shape of its
 * own, so it is not told by colour alone.
 */
import { Minus, Phone, Smartphone } from "lucide-react";
import { cn } from "@/lib/cn";
import { type Presence, presenceText } from "@/lib/presence";

/** Lucide's clock without its circle: the disc is the face. */
const Hands = ({ size }: { size: number; viewBox?: string; "aria-hidden": "true" }) => (
  <svg
    aria-hidden="true"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={3}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 5v7l5 3" />
  </svg>
);

/** All the same disc in the same place; only offline is an empty ring. */
const SIGNS = {
  online: { Icon: null, tone: "bg-success forced-colors:bg-[CanvasText]" },
  offline: { Icon: null, tone: "border-2 border-muted" },
  call: { Icon: Phone, tone: "bg-danger text-bg" },
  dnd: { Icon: Minus, tone: "bg-danger text-bg" },
  away: { Icon: Hands, tone: "bg-warn text-bg" },
  mobile: { Icon: Smartphone, tone: "bg-muted text-bg" },
} as const;

/** Lucide draws to the edge of 24; in the small disc, which is no wider than the icon, that is cut off. */
const ROOMY = "-4 -4 32 32";

/** How far a circle's edge lies inside its square at the lower right (45°), per unit of its width. */
const EDGE = (1 - Math.SQRT1_2) / 2;

export const PresenceBadge = ({
  presence,
  avatar,
  silent = false,
}: {
  presence: Presence | null;
  /** The avatar's width: the sign's centre sits on its edge, and is smaller on a small one. */
  avatar: number;
  /** The text stands beside it, or it repeats with every message: not read out. */
  silent?: boolean;
}) => {
  if (!presence) return null;
  const text = presenceText(presence, new Date());
  const label = silent
    ? ({ "aria-hidden": true, title: text } as const)
    : ({ role: "img", "aria-label": text, title: text } as const);
  const { Icon, tone } = SIGNS[presence.kind];
  const width = avatar < 32 ? 12 : 16;
  const inset = avatar * EDGE - width / 2;
  return (
    <span
      {...label}
      className={cn(
        "absolute flex rounded-full border-bg bg-bg",
        width === 12 ? "border" : "border-2",
      )}
      style={{ width, height: width, right: inset, bottom: inset }}
    >
      <span className={cn("flex size-full items-center justify-center rounded-full", tone)}>
        {Icon ? (
          <Icon size={10} viewBox={width === 12 ? ROOMY : undefined} aria-hidden="true" />
        ) : null}
      </span>
    </span>
  );
};
