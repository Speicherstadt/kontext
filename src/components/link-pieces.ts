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

const intersection = (a: Box, b: Box): Box => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

/** Wie weit sich zwei Rechtecke in der Höhe überdecken; 0, wo sie sich berühren, sonst `null`. */
const shared = (a: Box, b: Box) => {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width < 0 || height < 0 ? null : height;
};

/**
 * Die Zeile des Links, zu der `inner` gehört: die, mit der es sich am weitesten überdeckt. Berührt es
 * zwei nur (gestapelte Bilder bei `font-size:0`), die untere, wenn die Zeilen an den Unterkanten der
 * Bilder liegen (`atBottom`), sonst die obere.
 */
const lineOf = (lines: Box[], inner: Box, atBottom: boolean) =>
  lines
    .map((line, index) => ({ index, height: shared(line, inner) }))
    .filter(({ height }) => height !== null)
    .sort(
      (a, b) =>
        Number(b.height) - Number(a.height) || (atBottom ? b.index - a.index : a.index - b.index),
    )[0]?.index;

/** Ob ein Teil des Links zu sehen ist; jsdom kennt `checkVisibility` nicht. */
const isShown = (element: Element) =>
  element.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true;

/**
 * So viele Teile und Rechtecke eines Links werden höchstens gemessen, mehr als jeder echte Link hat:
 * Gemessen wird bei jeder Mausbewegung, und die Mail kommt von Fremden. Was danach käme, zählt nicht;
 * die Zeilen des Links selbst bleiben.
 */
const MOST = 500;

type Part = { element: Element; rect: DOMRect };

/** Die Rechtecke der sichtbaren Nachfahren, in der Reihenfolge des Dokuments, höchstens `MOST`. */
const partsOf = (link: Element): Part[] => {
  const parts: Part[] = [];
  // Anders als querySelectorAll sammelt es nicht erst alle ein.
  const elements = Array.prototype.slice.call(link.getElementsByTagName("*"), 0, MOST);
  // Ein einziges Element kann über Tausende Zeilen reichen, und viele davon ineinander stecken.
  for (const element of elements.filter(isShown))
    for (const rect of element.getClientRects()) {
      if (parts.length === MOST) return parts;
      parts.push({ element, rect });
    }
  return parts;
};

const hasArea = ({ left, top, right, bottom }: Box) => left < right && top < bottom;

/** Wie `hasArea`, lässt aber den Streifen ohne Höhe gelten, der ein Link bei `font-size:0` ist. */
const isBox = ({ left, top, right, bottom }: Box) => left <= right && top <= bottom;

/** Die Breite der Mail im Fenster, nach oben und unten offen. */
const columnOf = (frame: Element | null): Box => {
  const { left, right } = frame?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
  return { left, top: -Infinity, right, bottom: Infinity };
};

/**
 * Sagt für ein Element, in welchem Ausschnitt es zu sehen ist, wäre das Fenster hoch genug: in der
 * Breite der Mail (`column`) und innerhalb der Vorfahren, die mit `overflow` abschneiden. Das tut kein Inline-Element, und bei
 * `absolute` erst der Vorfahr, auf den es sich bezieht (CSS 2.2, 11.1.1).
 */
const viewsIn = (column: Box, inWindow: (rect: DOMRect) => Box) => {
  const known = new Map<Element, Box>();
  const styleOf = (element: Element) =>
    element.ownerDocument.defaultView?.getComputedStyle(element);
  const viewOf = (element: Element): Box => {
    const position = styleOf(element)?.position;
    if (position === "fixed") return column;
    return insideOf(
      position === "absolute" ? (element as HTMLElement).offsetParent : element.parentElement,
    );
  };
  const clips = (element: Element) => {
    const { overflow = "", display = "" } = styleOf(element) ?? {};
    const applies = element.localName === "svg" || !["inline", "contents"].includes(display);
    return applies && !["", "visible"].includes(overflow);
  };
  const insideOf = (element: Element | null): Box => {
    // `overflow` am <body> gilt dem ganzen Fenster der Mail, nicht seinem Kasten (ebd.).
    if (!element || element === element.ownerDocument.body) return column;
    const before = known.get(element);
    if (before) return before;
    const view = viewOf(element);
    const inside = clips(element)
      ? intersection(view, inWindow(element.getBoundingClientRect()))
      : view;
    known.set(element, inside);
    return inside;
  };
  return viewOf;
};

/**
 * Die sichtbaren Stücke eines Links im Fenster, meist eines je Zeile (in Chromium auch eines je
 * Kind): Die Hülle eines umbrochenen Links reicht über fast die ganze Mail (#505). Bilder und Knöpfe
 * darin zählen zu ihrer Zeile (#676): Um `<a><img></a>` ist das `<a>` selbst nur ein Streifen in
 * Texthöhe am unteren Rand des Bilds, bei `font-size:0` sogar ohne Höhe. Was keine Zeile berührt
 * (ein gesetztes Bild, ein Link mit `display:contents`), ist ein eigenes Stück.
 */
export const piecesOf = (link: Element, frame: Element | null): Box[] => {
  const origin = originOf(frame);
  const inWindow = (rect: DOMRect): Box => ({
    left: origin.left + rect.left,
    top: origin.top + rect.top,
    right: origin.left + rect.right,
    bottom: origin.top + rect.bottom,
  });
  const column = columnOf(frame);
  const screen: Box = { ...column, top: 0, bottom: window.innerHeight };
  const viewOf = viewsIn(column, inWindow);
  const linkView = viewOf(link);
  const allLines = [...link.getClientRects()]
    .map((rect) => intersection(linkView, inWindow(rect)))
    .filter(isBox);
  // Ohne Fläche ist etwas ausgeblendet, abgeschnitten, hinausgeschoben oder ein Zählpixel.
  const parts = partsOf(link)
    .map(({ element, rect }) => intersection(viewOf(element), inWindow(rect)))
    .filter(hasArea);
  const first = allLines[0];
  const atBottom = parts.some((box) => first && box.top < first.top);
  const inner = parts.filter((box) => hasArea(intersection(screen, box)));
  // Ein Bild am Rand des Fensters gehört auch dann zu seiner Zeile, wenn die schon darunter liegt;
  // sonst fiele es der Zeile darüber zu.
  const reach = inner.reduce(union, screen);
  const lines = allLines.filter((line) => isBox(intersection(reach, line))).slice(0, MOST);
  // Einmal je Teil, nicht je Zeile und Teil: Eine Mail kann Hunderte davon in einen Link packen.
  const owners = inner.map((box) => lineOf(lines, box, atBottom));
  return [
    ...lines.map((line, index) =>
      inner.filter((_, part) => owners[part] === index).reduce(union, line),
    ),
    ...inner.filter((_, part) => owners[part] === undefined),
  ]
    .map((piece) => intersection(screen, piece))
    .filter(isBox);
};

export const pieceAt = (pieces: Box[], { x, y }: { x: number; y: number }) =>
  pieces.find(({ left, top, right, bottom }) => left <= x && x < right && top <= y && y < bottom);

export const sameBox = (a?: Box, b?: Box) =>
  a?.left === b?.left && a?.top === b?.top && a?.right === b?.right && a?.bottom === b?.bottom;
