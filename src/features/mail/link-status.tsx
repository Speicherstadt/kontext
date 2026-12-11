/**
 * The status line under a mail: where the link under the pointer or the keyboard's focus leads,
 * moved aside where it would cover that link (WCAG 2.2, SC 2.4.11). Fed by `useLinkGuard`.
 */
import { AlertTriangle } from "lucide-react";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import type { LinkTarget } from "@/lib/link-check";

/** Ein Rechteck im Fenster. */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Was die Statuszeile zeigt und wo: unter dem Rahmen der Mail (`left`, `width`), nicht über dem
 * Link (`link`, im Fenster).
 */
export type Hovered = { target: LinkTarget; left: number; width: number; link: Box };

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Abstand zwischen Link und ausgewichener Zeile, damit sie nicht am Link klebt. */
const GAP = 8;

/** Der Platz rechts neben dem Link (mit `GAP`) bis zum rechten Rand der Mail. */
export const roomRight = ({ left, width, link }: Hovered) => left + width - link.right - GAP;

/** Der Platz links vor dem Link (mit `GAP`) ab dem linken Rand der Mail. */
const roomLeft = ({ left, link }: Hovered) => link.left - left - GAP;

/** Wo die Zeile steht: links oder rechts unter der Mail, und wie breit sie höchstens wird. */
export type Place = { side: "left" | "right"; maxWidth: number };

/**
 * Wo die Zeile (`line`, gemessen links in voller Breite) steht. Verdeckt sie dort den Link, weicht
 * sie wie Chromiums Statusblase vor dem Mauszeiger aus (`AvoidMouse` in status_bubble_views.cc):
 * nach rechts auf den Platz neben dem Link (`roomRight`), sonst links gekürzt auf den Platz davor.
 * Schmaler als ein Drittel der Mail wird sie dafür nicht, so breit wie Chromiums Statusblase
 * (`GetStandardStatusBubbleWidth`). Reicht der Platz auf keiner Seite (ein Knopf so breit wie die
 * Mail), bleibt sie links und verdeckt den Link teilweise (#479): Ein Sprung über die ganze Mail
 * lenkte mehr ab. Mit der Tastatur scrollt der Browser den Link über sie
 * (`scroll-padding-bottom` der Leseansicht, WCAG 2.2, SC 2.4.11).
 */
export const placeLine = (hovered: Hovered, line: Box): Place => {
  // Keine Kopie mit `...`: Die Seiten eines DOMRect sind Getter, die sie nicht mitnimmt.
  const { top, bottom } = line;
  const size = line.right - line.left;
  const atLeft = { top, bottom, left: hovered.left, right: hovered.left + size };
  const full: Place = { side: "left", maxWidth: hovered.width };
  if (!overlaps(atLeft, hovered.link)) return full;
  const least = Math.min(size, hovered.width / 3);
  if (roomRight(hovered) >= least) return { side: "right", maxWidth: roomRight(hovered) };
  if (roomLeft(hovered) >= least) return { side: "left", maxWidth: roomLeft(hovered) };
  return full;
};

/**
 * The host as it stands out in the status line and atop the link's menu: red when suspicious, and
 * a host too long for its room keeps its end, where the domain is.
 */
export const LinkHost = ({
  target,
  className = "",
}: {
  target: LinkTarget;
  className?: string;
}) => (
  <span
    dir="rtl"
    className={`min-w-0 truncate font-semibold ${target.warning ? "text-danger" : "text-fg"} ${className}`}
  >
    <bdi dir="ltr">{target.host}</bdi>
  </span>
);

/**
 * At the bottom of the window, under the mail, like a browser's status bubble: under the frame's
 * end it would cover a short mail's last line. Over the link itself it moves aside (`placeLine`).
 * The host never gives way: path and scheme shrink first, and a host too long for the line keeps
 * its end, where the domain is (as Chromium's `ElideUrl` does). Seen, not read out: a suspicious
 * link says so itself (`aria-description`).
 */
export const LinkStatus = ({ hovered }: { hovered: Hovered | null }) => {
  const line = useRef<HTMLDivElement>(null);
  // Wo die Zeile für dieses Ziel steht. Ein neues misst sie erst links in voller Breite, nicht in
  // der schmaleren Lage für das vorige.
  const [placed, setPlaced] = useState<{ for: Hovered; style: CSSProperties } | null>(null);
  // Gemessen vor dem Zeichnen: Die Breite der Zeile hängt am Ziel.
  useLayoutEffect(() => {
    if (!hovered || !line.current) return;
    const { side, maxWidth } = placeLine(hovered, line.current.getBoundingClientRect());
    if (side === "left" && maxWidth === hovered.width) return;
    setPlaced({
      for: hovered,
      // `right` zählt wie `fixed` vom Rand des Fensters ohne Scrollbalken.
      style:
        side === "right"
          ? { right: document.documentElement.clientWidth - hovered.left - hovered.width, maxWidth }
          : { left: hovered.left, maxWidth },
    });
  }, [hovered]);
  if (!hovered) return null;
  const { before, after, warning } = hovered.target;
  return (
    <div
      ref={line}
      aria-hidden="true"
      className="pointer-events-none fixed bottom-[calc(8px+env(safe-area-inset-bottom))] z-30 flex items-center overflow-hidden rounded-md border border-border bg-bg px-2 py-1 font-mono text-[12px] whitespace-nowrap text-muted shadow-sm"
      style={
        placed?.for === hovered ? placed.style : { left: hovered.left, maxWidth: hovered.width }
      }
    >
      {warning ? <AlertTriangle size={12} className="mr-1 shrink-0 text-danger" /> : null}
      <span className="min-w-0 truncate">{before}</span>
      <LinkHost
        target={hovered.target}
        // Beside the warning sign (12px and its 4px margin) the host has that much less room.
        className={`shrink-0 ${warning ? "max-w-[calc(100%-16px)]" : "max-w-full"}`}
      />
      <span className="min-w-0 shrink-[100] truncate">{after}</span>
    </div>
  );
};
