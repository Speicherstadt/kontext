/**
 * Der Text eines Links in einer Mail: wie er zu sehen ist, und dass er so zu sehen ist, wie er
 * geprüft wird. Zeichen für die Schreibrichtung und `unicode-bidi` ordnen Text um, auch in einem
 * Link dahinter, bis der Absatz endet (UAX #9; CSS Writing Modes 3, 2.4.2). Geändert wird nur, was
 * der Frame zeigt, und nur bei einem Link, den das betrifft; jeder andere bleibt, wie er ist.
 */
import { isLtrAddress, reorderingControls } from "@/lib/link-order";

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

const setImportant = (element: Element, name: string, value: string) =>
  (element as HTMLElement | SVGElement).style?.setProperty(name, value, "important");

const overrides = (view: Window, element: Element) =>
  view.getComputedStyle(element).unicodeBidi.includes("override");

/** Ein geschlossenes Paar aus LRO oder RLO und PDF wirkt nicht über sich hinaus (BD11). */
const CLOSED_OVERRIDE = /[\u202d\u202e][^\u202a-\u202e\u2066-\u2069]*\u202c/gu;

const leavesOverride = (text: string) => /[\u202d\u202e]/.test(text.replace(CLOSED_OVERRIDE, ""));

/** Je Absatz, ob ein LRO oder RLO in ihm über sich hinaus wirken kann; einmal gelesen für alle Links darin. */
export type Paragraphs = Map<Element, boolean>;

const readParagraph = (paragraphs: Paragraphs, element: Element): boolean => {
  const known = paragraphs.get(element);
  if (known !== undefined) return known;
  const leaves = leavesOverride(element.textContent ?? "");
  paragraphs.set(element, leaves);
  return leaves;
};

/** Ob ein LRO oder RLO, `<bdo>` oder `unicode-bidi` im Absatz um den Link auch in ihm gelten kann. */
const isReordered = (view: Window, element: Element | null, paragraphs: Paragraphs): boolean => {
  if (!element) return false;
  if (overrides(view, element)) return true;
  return breaksLine(view.getComputedStyle(element).display)
    ? readParagraph(paragraphs, element)
    : isReordered(view, element.parentElement, paragraphs);
};

/**
 * Hebt auf, was Elemente im Link umordnen: `<bdo>` immer, ein eigenes `dir` um einen Teil einer
 * Adresse nur dort. Um den ganzen Text ist `dir="ltr"` üblich, ebenso in arabischem Text.
 */
const settleElements = (view: Window, link: Element, address: boolean) => {
  if (overrides(view, link)) setImportant(link, "unicode-bidi", "isolate");
  const whole = link.textContent?.trim();
  for (const element of link.querySelectorAll("*")) {
    const splits =
      address &&
      view.getComputedStyle(element).unicodeBidi !== "normal" &&
      element.textContent?.trim() !== whole;
    if (splits || overrides(view, element)) setImportant(element, "unicode-bidi", "normal");
  }
};

const textNodes = (node: Node): Node[] =>
  node.nodeType === Node.TEXT_NODE ? [node] : [...node.childNodes].flatMap(textNodes);

/** Zeigt den Text eines Links in der Reihenfolge, in der er geprüft wird. */
export const settleOrder = (link: Element, paragraphs: Paragraphs) => {
  const view = link.ownerDocument.defaultView;
  // Als `inline-block` ein eigener Absatz: Ein PDI im Link beendete ein Isolat, das nicht.
  if (view && isReordered(view, link.parentElement, paragraphs)) {
    setImportant(link, "unicode-bidi", "isolate");
    if (view.getComputedStyle(link).display === "inline")
      setImportant(link, "display", "inline-block");
  }
  const text = textOf(link);
  if (view) settleElements(view, link, isLtrAddress(text));
  const controls = reorderingControls(text);
  if (!controls) return;
  for (const node of textNodes(link)) node.nodeValue = (node.nodeValue ?? "").replace(controls, "");
};
