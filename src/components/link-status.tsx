/**
 * The status line under a mail: where the link under the pointer or the keyboard's focus leads,
 * moved aside or right above it where it would cover that link (WCAG 2.2, SC 2.4.11). Fed by `useLinkGuard`.
 */
import { AlertTriangle } from "lucide-react";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LinkTarget } from "@/lib/link-check";

/** Ein Rechteck im Fenster. */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Was die Statuszeile zeigt und wo: unter dem Rahmen der Mail (`left`, `width`), ohne den Link
 * zu verdecken. Der hat ein Stück je Zeile, über die er umbricht (`getClientRects`, im Fenster), #505.
 * `pointed` ist das Stück unter dem Mauszeiger; bei Tastaturfokus fehlt es (#511).
 */
export type Hovered = {
  target: LinkTarget;
  left: number;
  width: number;
  pieces: Box[];
  pointed?: Box;
};

export const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Abstand zwischen Link und ausgewichener Zeile, damit sie nicht am Link klebt. */
const GAP = 8;

/** Abstand zwischen dem Link und der Zeile über ihm: eng, damit sie zu ihm gehört. */
const GAP_ABOVE = 4;

/** So viele Zeilenhöhen darf ein Link hoch sein, damit die Zeile über ihn rückt (ein Knopf, kein Bild). */
const TALLEST = 3;

/** Wo die Zeile steht: unten rechts, unten ab `left` oder über dem Link, und wie breit höchstens. */
export type Place =
  | { side: "right"; maxWidth: number }
  | { side: "left"; left: number; maxWidth: number }
  | { side: "above"; left: number; top: number; maxWidth: number };

/**
 * Die freien Strecken unter der Mail in der Höhe der Zeile, von links nach rechts: vor, zwischen
 * und nach den Stücken des Links dort, mit `GAP` Abstand zu ihnen.
 */
const freeRoom = ({ left, width }: Hovered, pieces: Box[], { top, bottom }: Box) => {
  // Ein Link hat ein Stück je umbrochener Zeile, also wenige: Kopieren je Schritt kostet nichts.
  const { from, room } = pieces
    .filter((piece) => piece.top < bottom && top < piece.bottom)
    .sort((a, b) => a.left - b.left)
    .reduce<{ from: number; room: { left: number; width: number }[] }>(
      (state, piece) => ({
        from: Math.max(state.from, piece.right + GAP),
        room: [...state.room, { left: state.from, width: piece.left - GAP - state.from }],
      }),
      { from: left, room: [] },
    );
  return [...room, { left: from, width: left + width - from }];
};

/** Links unter der Mail in voller Breite. */
const fullWidth = ({ left, width }: Hovered): Place => ({ side: "left", left, maxWidth: width });

/** Der Platz für die Zeile, die keines der `pieces` verdeckt; `null`, wenn er nirgends reicht. */
const placeBeside = (hovered: Hovered, pieces: Box[], line: Box): Place | null => {
  // Keine Kopie mit `...`: Die Seiten eines DOMRect sind Getter, die sie nicht mitnimmt.
  const { top, bottom } = line;
  const size = line.right - line.left;
  const atLeft = { top, bottom, left: hovered.left, right: hovered.left + size };
  if (!pieces.some((piece) => overlaps(atLeft, piece))) return fullWidth(hovered);
  const least = Math.min(size, hovered.width / 3);
  const room = freeRoom(hovered, pieces, line);
  const right = room.at(-1);
  if (right && right.width >= least) return { side: "right", maxWidth: right.width };
  const before = room.find((free) => free.width >= least);
  return before ? { side: "left", left: before.left, maxWidth: before.width } : null;
};

/**
 * Direkt über dem Link, bündig mit ihm, solange die Zeile in die Mail passt. Bricht er über mehr
 * Zeilen um, als `TALLEST` erlaubt, über dem Stück unter dem Zeiger (ohne Zeiger über dem obersten,
 * das sie verdeckte). `null` bei einem hohen Stück (ein Bild): Der Sprung wäre weit, und unten
 * verdeckt sie davon nur den Rand.
 */
const placeAbove = (hovered: Hovered, line: Box): Place | null => {
  const fromTop = [...hovered.pieces].sort((a, b) => a.top - b.top);
  const read = hovered.pointed ?? fromTop.find((piece) => overlaps(line, piece));
  const height = line.bottom - line.top;
  const near = (piece?: Box) => piece && read && read.bottom - piece.top <= TALLEST * height;
  const piece = [fromTop[0], read].find(near);
  if (!piece) return null;
  const last = hovered.left + hovered.width - (line.right - line.left);
  return {
    side: "above",
    left: Math.max(hovered.left, Math.min(piece.left, last)),
    top: piece.top - GAP_ABOVE - height,
    maxWidth: hovered.width,
  };
};

/**
 * Wo die Zeile (`line`, gemessen links in voller Breite) steht. Verdeckt sie dort ein Stück des
 * Links, weicht sie wie Chromiums Statusblase vor dem Mauszeiger aus (`AvoidMouse` in
 * status_bubble_views.cc): nach rechts auf den Platz neben dem Link, sonst gekürzt auf den Platz
 * davor oder, bei einem umbrochenen Link, zwischen seinen Stücken (#505). Schmaler als ein Drittel
 * der Mail wird sie dafür nicht, so breit wie Chromiums Statusblase
 * (`GetStandardStatusBubbleWidth`). Reicht der Platz neben allen Stücken nirgends, sucht sie ihn
 * neben dem Stück unter dem Zeiger allein und darf die übrigen verdecken: Gelesen wird dieses,
 * das Ziel steht ganz in der Zeile (#511). Reicht er auch dort nicht (ein Knopf so breit wie die
 * Mail), rückt sie direkt über den Link; nur bei einem hohen (ein Bild) bleibt sie links und
 * verdeckt ihn teilweise (#479): Ein Sprung über die ganze Mail lenkte mehr ab. Mit der Tastatur
 * scrollt der Browser den Link über sie (`scroll-padding-bottom` der Leseansicht, WCAG 2.2,
 * SC 2.4.11).
 */
export const placeLine = (hovered: Hovered, line: Box): Place =>
  placeBeside(hovered, hovered.pieces, line) ??
  (hovered.pointed ? placeBeside(hovered, [hovered.pointed], line) : null) ??
  placeAbove(hovered, line) ??
  fullWidth(hovered);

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
 * end it would cover a short mail's last line. Over the link itself it moves aside or above it
 * (`placeLine`).
 * The host never gives way: path and scheme shrink first, and a host too long for the line keeps
 * its end, where the domain is (as Chromium's `ElideUrl` does). Seen, not read out: a suspicious
 * link says so itself (`aria-description`). In den body gehängt: Im Dialog eines Termins wäre der
 * mit `translate` zentrierte Dialog der Bezug von `fixed`, die Zeile stünde nach Fensterkoordinaten
 * darin zu weit rechts, und der Dialog bekäme einen Scrollbalken und hüpfte.
 */
export const LinkStatus = ({ hovered }: { hovered: Hovered | null }) => {
  const line = useRef<HTMLDivElement>(null);
  // Wo die Zeile für dieses Ziel steht. Ein neues misst sie erst links in voller Breite, nicht in
  // der schmaleren Lage für das vorige.
  const [placed, setPlaced] = useState<{ for: Hovered; style: CSSProperties } | null>(null);
  // Gemessen vor dem Zeichnen: Die Breite der Zeile hängt am Ziel.
  useLayoutEffect(() => {
    if (!hovered || !line.current) return;
    const place = placeLine(hovered, line.current.getBoundingClientRect());
    if (place.side === "left" && place.maxWidth === hovered.width) return;
    const { maxWidth } = place;
    setPlaced({
      for: hovered,
      // `right` zählt wie `fixed` vom Rand des Fensters ohne Scrollbalken.
      style:
        place.side === "right"
          ? { right: document.documentElement.clientWidth - hovered.left - hovered.width, maxWidth }
          : place.side === "above"
            ? { left: place.left, top: place.top, bottom: "auto", maxWidth }
            : { left: place.left, maxWidth },
    });
  }, [hovered]);
  if (!hovered) return null;
  const { before, after, warning } = hovered.target;
  return createPortal(
    <div
      ref={line}
      aria-hidden="true"
      className="pointer-events-none fixed bottom-[calc(8px+env(safe-area-inset-bottom))] z-50 flex items-center overflow-hidden rounded-md border border-border bg-bg px-2 py-1 font-mono text-[12px] whitespace-nowrap text-muted shadow-sm"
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
    </div>,
    document.body,
  );
};
