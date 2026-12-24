/** Wo die Stücke eines Links im Fenster liegen, für die Statuszeile (`link-status.tsx`). */
import { type Box, overlaps } from "./link-status";

export const originOf = (frame: Element | null) =>
  frame?.getBoundingClientRect() ?? { left: 0, top: 0 };

const union = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

/**
 * Die Stücke eines Links im Fenster, eines je Zeile: Die Hülle eines umbrochenen Links reicht
 * über fast die ganze Mail (#505). Ein Bild darin zählt zu seiner Zeile: Um `<a><img></a>` ist das
 * `<a>` selbst nur ein Streifen in Texthöhe am unteren Rand des Bilds.
 */
export const piecesOf = (link: Element, frame: Element | null): Box[] => {
  const origin = originOf(frame);
  const inWindow = (rect: DOMRect): Box => ({
    left: origin.left + rect.left,
    top: origin.top + rect.top,
    right: origin.left + rect.right,
    bottom: origin.top + rect.bottom,
  });
  // Ohne Fläche ist ein Bild ausgeblendet.
  const pictures = [...link.querySelectorAll("img")]
    .map((picture) => picture.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0)
    .map(inWindow);
  return [...link.getClientRects()]
    .map(inWindow)
    .map((piece) => pictures.filter((picture) => overlaps(picture, piece)).reduce(union, piece));
};

export const pieceAt = (pieces: Box[], { x, y }: { x: number; y: number }) =>
  pieces.find(({ left, top, right, bottom }) => left <= x && x < right && top <= y && y < bottom);

export const sameBox = (a?: Box, b?: Box) =>
  a?.left === b?.left && a?.top === b?.top && a?.right === b?.right && a?.bottom === b?.bottom;
