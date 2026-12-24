/** Wo die Stücke eines Links im Fenster liegen, für die Statuszeile (`link-status.tsx`). */
import type { Box } from "./link-status";

export const originOf = (frame: Element | null) =>
  frame?.getBoundingClientRect() ?? { left: 0, top: 0 };

const union = (a: Box, b: Box): Box => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

/** Wie weit sich zwei Rechtecke in der Höhe überdecken; 0, wo sie sich berühren, sonst `null`. */
const shared = (a: Box, b: Box) => {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width < 0 || height < 0 ? null : height;
};

/** Die Zeile des Links, zu der `inner` gehört: die, mit der es sich am weitesten überdeckt. */
const lineOf = (lines: Box[], inner: Box) =>
  lines
    .map((line, index) => ({ index, height: shared(line, inner) }))
    .filter(({ height }) => height !== null)
    .sort((a, b) => Number(b.height) - Number(a.height))[0]?.index;

/**
 * Die Stücke eines Links im Fenster, eines je Zeile: Die Hülle eines umbrochenen Links reicht
 * über fast die ganze Mail (#505). Bilder und Knöpfe darin zählen zu ihrer Zeile (#676): Um
 * `<a><img></a>` ist das `<a>` selbst nur ein Streifen in Texthöhe am unteren Rand des Bilds, bei
 * `font-size:0` sogar ohne Höhe.
 */
export const piecesOf = (link: Element, frame: Element | null): Box[] => {
  const origin = originOf(frame);
  const inWindow = (rect: DOMRect): Box => ({
    left: origin.left + rect.left,
    top: origin.top + rect.top,
    right: origin.left + rect.right,
    bottom: origin.top + rect.bottom,
  });
  const lines = [...link.getClientRects()].map(inWindow);
  // Ohne Fläche ist etwas ausgeblendet oder ein Zählpixel.
  const inner = [...link.querySelectorAll("*")]
    .flatMap((element) => [...element.getClientRects()])
    .filter(({ width, height }) => width > 0 && height > 0)
    .map(inWindow);
  return lines.map((line, index) =>
    inner.filter((box) => lineOf(lines, box) === index).reduce(union, line),
  );
};

export const pieceAt = (pieces: Box[], { x, y }: { x: number; y: number }) =>
  pieces.find(({ left, top, right, bottom }) => left <= x && x < right && top <= y && y < bottom);

export const sameBox = (a?: Box, b?: Box) =>
  a?.left === b?.left && a?.top === b?.top && a?.right === b?.right && a?.bottom === b?.bottom;
