/**
 * Der Text eines Links in einer Mail: wie er zu sehen ist, und ob er in einer anderen Reihenfolge
 * zu sehen sein kann, als er geprüft wird. Zeichen für die Schreibrichtung, `dir` und `unicode-bidi`
 * ordnen Text um, auch in einem Link dahinter, bis der Absatz endet (UAX #9; CSS Writing Modes 3,
 * 2.4.2). Hier wird nur gelesen: Die Mail bleibt, wie sie ist, und link-guard.tsx fragt nach.
 */
import {
  EDGE_SPACE,
  hasLtrWord,
  isReversed,
  joinOrders,
  mayBeAddress,
  ORDERS,
  type Order,
  orderIn,
  PLAIN,
  reordersInside,
  withoutLeading,
} from "@/lib/link-order";

/** A box that starts a line of its own, where `innerText` breaks the text. */
const breaksLine = (display: string) => !display.startsWith("inline") && display !== "contents";

/**
 * The text one sees, in HTML and in SVG (which has no `innerText`): without what the mail hid
 * with `display: none`, `visibility: hidden`, `opacity: 0` or `font-size: 0`, a text that would
 * otherwise carry the shown host on to the real one. A link not laid out yet (in a closed
 * `<details>`) counts with all its text, which `innerText` would give as empty; so does every link
 * in a browser without `checkVisibility` (Safari before 17.4).
 */
export const textOf = (link: Element): string => {
  const view = link.ownerDocument.defaultView;
  if (!view || !link.checkVisibility?.()) return link.textContent ?? "";
  const shows = (element: Element | null) =>
    element?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    Number.parseFloat(view.getComputedStyle(element).fontSize) > 0;
  const read = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE)
      return shows(node.parentElement) ? (node.nodeValue ?? "") : "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const element = node as Element;
    if (element.localName === "br") return "\n";
    const inner = [...element.childNodes].map(read).join("");
    return breaksLine(view.getComputedStyle(element).display) ? `\n${inner}\n` : inner;
  };
  return read(link);
};

/** Kästen mit eigenen Absätzen; jede andere Darstellung, auch `ruby`, gehört zum Text um sie herum. */
const HOLDS_PARAGRAPHS = /^(block|flow-root|list-item|flex|grid|table|table-cell|table-caption)$/;

/** Was der Stil eines Elements für die Reihenfolge in ihm bedeutet. */
type Traits = {
  order: Order;
  holdsParagraphs: boolean;
  /** Es wird in der Zeile für sich angeordnet: in Text von rechts nach links an seinem Platz. */
  standsApart: boolean;
};

const traitsFrom = ({ direction, display, unicodeBidi }: CSSStyleDeclaration): Traits => {
  const overrides = unicodeBidi.includes("override");
  return {
    order: {
      // Mit `plaintext` gibt der erste Buchstabe des Absatzes die Richtung vor, nicht `direction`.
      rtl: direction === "rtl" || unicodeBidi === "plaintext",
      reversesLtr: overrides && direction === "rtl",
      reversesRtl: overrides && direction !== "rtl",
    },
    holdsParagraphs: HOLDS_PARAGRAPHS.test(display),
    standsApart: display.startsWith("inline") && (display !== "inline" || unicodeBidi !== "normal"),
  };
};

/** Liest zu jedem Element nur einmal, auch wenn mehrere Links es brauchen. */
const once = <T>(read: (element: Element) => T) => {
  const known = new Map<Element, T>();
  return (element: Element): T => {
    const value = known.get(element) ?? read(element);
    known.set(element, value);
    return value;
  };
};

/** Was unter `root` liegt, in der Reihenfolge des Dokuments. */
const nodesIn = (root: Node, kinds: number): Node[] => {
  const document = root.ownerDocument ?? (root as Document);
  const walker = document.createTreeWalker(root, kinds);
  const nodes: Node[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
};

const ordering = (root: Node) =>
  nodesIn(root, NodeFilter.SHOW_TEXT).filter(({ nodeValue }) => ORDERS.test(nodeValue ?? ""));

/** Der Kasten, in dem die Zeile eines Elements steht, und was die Elemente bis dorthin vorgeben. */
type Line = { box: Element; order: Order };

const lineReader = (view: Window) => {
  const traitsOf = once((element) => traitsFrom(view.getComputedStyle(element)));
  const lineOf: (element: Element) => Line = once((element) => {
    const { order, holdsParagraphs } = traitsOf(element);
    const around = !holdsParagraphs && element.parentElement && lineOf(element.parentElement);
    return around
      ? { box: around.box, order: joinOrders(order, around.order) }
      : { box: element, order };
  });
  return { traitsOf, lineOf };
};

/** Was der Text um einen Link für die Reihenfolge in ihm vorgibt, und die Stile dafür. */
export type Surroundings = {
  traitsOf: (element: Element) => Traits;
  orderAt: (link: Element) => Order;
};

/** Liest die Zeichen in `root` einmal, je Kasten zusammengefasst, ob vor oder hinter einem Link. */
export const readSurroundings = (view: Window, root: Node): Surroundings => {
  const { traitsOf, lineOf } = lineReader(view);
  const orders = new Map<Element, Order>();
  for (const { parentElement, nodeValue } of ordering(root)) {
    if (!parentElement) continue;
    const { box } = lineOf(parentElement);
    orders.set(box, joinOrders(orders.get(box) ?? PLAIN, orderIn(nodeValue ?? "")));
  }
  const orderAt = (link: Element) => {
    const { box, order } = lineOf(link);
    return joinOrders(order, orders.get(box) ?? PLAIN);
  };
  return { traitsOf, orderAt };
};

type Part = { element: Element; traits: Traits };

/** Ob eines der Elemente zwischen dem ersten und dem letzten Wort beginnt oder endet. */
const splitsWords = (elements: Element[], nodes: Node[], words: Node[]): boolean => {
  const [first, last] = [words[0], words.at(-1)];
  if (!first || !last) return false;
  const between = new Set(nodes.slice(nodes.indexOf(first) + 1, nodes.indexOf(last)));
  return elements.some((element) =>
    between.has(element)
      ? element.textContent !== ""
      : element.contains(first) !== element.contains(last),
  );
};

const hasSpaceAtEdge = (element: Element) => {
  const text = element.textContent ?? "";
  return text !== text.trim();
};

/** Ob in einem Link, der sich als Adresse liest, etwas deren Teile umordnen kann. */
const reordersAddress = (link: Element, shown: string, rtl: boolean, parts: Part[]): boolean => {
  if (!mayBeAddress(shown.replace(/\s/g, ""))) return false;
  const whole = link.textContent ?? "";
  const apart = parts.flatMap(({ element, traits }) =>
    rtl && traits.standsApart ? [element] : [],
  );
  const spaceMoves = EDGE_SPACE.test(whole) || apart.some(hasSpaceAtEdge);
  if (!spaceMoves && !mayBeAddress(shown)) return false;
  const nodes = nodesIn(link, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const words = nodes.filter((node) => hasLtrWord(node.nodeValue ?? ""));
  const lettered = nodes.filter((node) => /\p{L}/u.test(node.nodeValue ?? ""));
  return (
    splitsWords(apart, nodes, words) ||
    reordersInside(whole, {
      // Stehen die Buchstaben in verschiedenen Elementen, kann einer unsichtbar sein.
      letters: new Set(lettered.map((node) => node.parentElement)).size > 1,
      rtl,
    })
  );
};

/** Wie sich ein Link liest, und ob er in einer anderen Reihenfolge zu sehen sein kann. */
export const readLink = (
  link: Element,
  surroundings?: Surroundings,
): { readings: string[]; mayDiffer: boolean } => {
  const text = textOf(link);
  const view = link.ownerDocument.defaultView;
  if (!view) return { readings: [text], mayDiffer: false };
  // Für einen einzelnen Link reicht der Kasten, in dem er steht.
  const { traitsOf, orderAt } =
    surroundings ?? readSurroundings(view, lineReader(view).lineOf(link).box);
  const parts = [link, ...link.querySelectorAll("*")].map((element) => ({
    element,
    traits: traitsOf(element),
  }));
  // Auch was nicht zu sehen ist, kann ordnen; mit `display: none` täte es das nicht, zählt hier aber mit.
  const order = ordering(link)
    .map((node) => orderIn(node.nodeValue ?? ""))
    .reduce(joinOrders, orderAt(link));
  const rtl = order.rtl || parts.some(({ traits }) => traits.order.rtl);
  const mayDiffer =
    isReversed(link, order) ||
    parts.some(({ element, traits }) => isReversed(element, traits.order)) ||
    reordersAddress(link, text, rtl, parts);
  return { readings: rtl ? [text, withoutLeading(text)] : [text], mayDiffer };
};
