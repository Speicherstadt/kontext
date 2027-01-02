/**
 * Der Link, für den die Statuszeile (link-status.tsx) steht: wo er liegt, auch wenn die Seite unter
 * ihm scrollt, und ob Esc die Zeile ausgeblendet hat. Gemeldet wird er von link-guard.tsx.
 */
import type { LinkTarget } from "@/lib/link-check";
import { isTyping, listOpen, shortcutKey } from "@/lib/shortcuts";
import { originOf, pieceAt, piecesOf, sameBox } from "./link-pieces";
import type { Box, Hovered } from "./link-status";

/** Eine Stelle, in den Koordinaten eines Dokuments oder des Fensters. */
export type Point = { x: number; y: number };

/**
 * Die Links, deren Zeile Esc ausgeblendet hat: bis der Zeiger oder der Fokus sie verlässt, jeder
 * für sich, denn beide können auf verschiedenen Links ruhen.
 */
const trackHidden = () => {
  const pointed = new Set<Element>();
  const focused = new Set<Element>();
  const hideUntil = (links: Set<Element>, link: Element, end: "pointerleave" | "blur") => {
    links.add(link);
    link.addEventListener(end, () => links.delete(link), { once: true });
  };
  return {
    add: (link: Element, underPointer: boolean) => {
      // Die Zeile kann für den Fokus stehen, während der Zeiger auf demselben Link ruht.
      if (underPointer || link.matches(":hover")) hideUntil(pointed, link, "pointerleave");
      if (link.ownerDocument.activeElement === link) hideUntil(focused, link, "blur");
    },
    has: (link: Element, underPointer: boolean) => (underPointer ? pointed : focused).has(link),
  };
};

/**
 * Liegt der Fokus in einem Menü, einer Auswahlliste oder einem Dialog, der nicht um `box` steht,
 * oder tippt man bei offenen Vorschlägen, gilt Esc diesen.
 */
const focusInOtherLayer = (box: Element) => {
  const focus = document.activeElement;
  const layer = focus?.closest(
    '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
  );
  return Boolean(layer && !layer.contains(box)) || (isTyping(focus) && listOpen());
};

/** Blendet eine Zeile aus, wenn Esc ihr gilt; sagt, ob es ihr galt. */
type TakeEscape = (event: KeyboardEvent) => boolean;

/** Jede Beobachtung der Seite: Zeiger und Fokus können in verschiedenen Mails je eine Zeile zeigen. */
const lines = new Set<TakeEscape>();

/** Bietet Esc diesen Zeilen an; was eine nimmt, geht nicht weiter: Ein Suchfeld leerte sich sonst. */
const offerEscape = (event: KeyboardEvent, to: Iterable<TakeEscape>) => {
  if (!Array.from(to, (take) => take(event)).includes(true)) return;
  event.preventDefault();
  event.stopPropagation();
};

/** Für Tasten im Frame einer Mail; sie erreichen das Fenster der App nicht. */
export const onFrameKey = (event: KeyboardEvent) => offerEscape(event, lines);

/**
 * Meldet den Link, für den die Statuszeile steht, und wo er liegt: Links in `box` selbst (`frame`
 * null) stehen schon in den Koordinaten des Fensters, die in einem Frame in seinen. `move` sagt,
 * wohin sich die Maus auf ihm bewegt. Esc blendet die Zeile aus (WCAG 2.2, SC 1.4.13).
 */
export const trackHovered = (
  box: Element,
  frame: Element | null,
  setHovered: (hovered: Hovered | null) => void,
  signal: AbortSignal,
) => {
  // let: lebt über die Ereignisse hinweg bis zum Aufräumen; der Link, für den die Zeile steht,
  // neu gemessen, wenn die Leseansicht unter ihm scrollt. `pointer` bleibt in den Koordinaten
  // des Fensters: Beim Scrollen ruht die Maus, aber der Frame unter ihr wandert. `pointed` ist das
  // zuletzt gemeldete Stück.
  let shown: { link: Element; target: LinkTarget; pointer?: Point; pointed?: Box } | null = null;
  // let: gilt, solange Esc gehalten ist; seine Wiederholungen gehören dem, was der Druck tat.
  let taken = false;
  const hidden = trackHidden();
  const inWindow = ({ x, y }: Point): Point => {
    const { left, top } = originOf(frame);
    return { x: left + x, y: top + y };
  };
  const report = () => {
    if (!shown) return setHovered(null);
    const { left, width } = box.getBoundingClientRect();
    const pieces = piecesOf(shown.link, frame);
    shown.pointed = shown.pointer && pieceAt(pieces, shown.pointer);
    setHovered({ target: shown.target, left, width, pieces, pointed: shown.pointed });
  };
  const show = (link: Element | null, target: LinkTarget | null, pointer?: Point) => {
    const visible = link && target && !hidden.has(link, Boolean(pointer));
    shown = visible ? { link, target, pointer: pointer && inWindow(pointer) } : null;
    report();
  };
  // Nur ein anderes Stück meldet neu, sonst zeichnete React bei jeder Mausbewegung.
  const move = (to: Point) => {
    if (!shown?.pointer) return;
    shown.pointer = inWindow(to);
    const now = pieceAt(piecesOf(shown.link, frame), shown.pointer);
    if (!sameBox(now, shown.pointed)) report();
  };
  // Mausrad oder Scrollbalken bewegen den Link ohne pointerover oder focusin (#479).
  const measureAgain = () => {
    if (shown) report();
  };
  const takeEscape = (event: KeyboardEvent) => {
    if (shortcutKey(event) !== "esc" || event.isComposing) return false;
    if (event.repeat) return taken;
    taken = shown !== null && !focusInOtherLayer(box);
    if (!shown || !taken) return false;
    hidden.add(shown.link, Boolean(shown.pointer));
    shown = null;
    report();
    return true;
  };
  lines.add(takeEscape);
  signal.addEventListener("abort", () => lines.delete(takeEscape));
  // Capture: vor Dialogen, die am Dokument hören (Radix, react-dismissable-layer).
  window.addEventListener("keydown", (event) => offerEscape(event, [takeEscape]), {
    capture: true,
    signal,
  });
  // Capture: Es scrollt die Leseansicht, nicht das Fenster, und `scroll` steigt nicht auf.
  window.addEventListener("scroll", measureAgain, { capture: true, passive: true, signal });
  return { show, move };
};
