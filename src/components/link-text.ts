/**
 * Der Text eines Links in einer Mail: was von ihm zu sehen ist und was darin und um ihn herum die
 * Reihenfolge seiner Zeichen ändern kann. Elemente stehen darin als die Zeichen, denen sie
 * entsprechen (CSS Writing Modes 3, 2.4.2); was diese bewirken, sagt lib/link-order.ts. Hier wird nur
 * gelesen: Die Mail bleibt, wie sie ist, und link-guard.tsx fragt nach.
 */
import {
  BIDI,
  hasRtlInside,
  orderingOnly,
  ordersIn,
  ordersInHtml,
  readInOrder,
} from "@/lib/link-order";

/** Kästen mit eigenen Zeilen; jede andere Darstellung, auch `ruby`, gehört zum Text um sie herum. */
const HAS_OWN_LINES = /^(block|flow-root|list-item|flex|grid|table|table-cell|table-caption)$/;

const SVG = "http://www.w3.org/2000/svg";

/** Was der Stil eines Elements für die Reihenfolge bedeutet, die Vorgaben als Zeichen. */
const traitsFrom = (element: Element, style: CSSStyleDeclaration) => {
  const { direction, display, unicodeBidi } = style;
  const isRtl = direction === "rtl";
  // `-webkit-rtl-ordering: visual` (Chromium, WebKit) ordnet wie `bidi-override`.
  const overrides =
    unicodeBidi.includes("override") || style.getPropertyValue("-webkit-rtl-ordering") === "visual";
  return {
    // Mit `plaintext` gibt der erste Buchstabe des Absatzes die Richtung vor, nicht `direction`.
    direction: isRtl || unicodeBidi === "plaintext" ? BIDI.RLI : "",
    override: overrides ? BIDI[isRtl ? "RLO" : "LRO"] : "",
    // In SVG steht der Text eines `<text>` in einer Zeile, was auch immer `display` sagt.
    hasOwnLines: element.namespaceURI !== SVG && HAS_OWN_LINES.test(display),
    standsApart: display !== "inline" || unicodeBidi !== "normal",
  };
};

type Traits = ReturnType<typeof traitsFrom>;

/** Liest zu jedem Element nur einmal, auch wenn mehrere Links es brauchen. */
const once = <T>(read: (element: Element) => T) => {
  const known = new Map<Element, T>();
  return (element: Element): T => {
    const value = known.get(element) ?? read(element);
    known.set(element, value);
    return value;
  };
};

/**
 * Der Text eines Elements zwischen den Zeichen, denen es entspricht. Mit `marksAll` ist auch der
 * Rand jedes anderen Elements zu erkennen.
 */
const asCharacters = (traits: Traits, inner: string, marksAll: boolean): string => {
  // Auch ein leerer Block, etwa ein Abstand oder ein Bild, trennt die Zeilen.
  if (!inner) return traits.hasOwnLines ? "\n" : "";
  if (traits.override) return traits.override + inner + BIDI.PDF;
  if (traits.hasOwnLines) return `\n${inner}\n`;
  if (traits.standsApart) return BIDI.LRI + inner + BIDI.PDI;
  return marksAll ? BIDI.LRM + inner + BIDI.LRM : inner;
};

/**
 * Liest Links in `root`: wie sie sich lesen, und ob sie in einer anderen Reihenfolge zu sehen sein
 * können. Was in der Mail ordnet, gilt für alle ihre Links: Bis wohin es reicht, hinge an jedem
 * Element dazwischen.
 */
export const linkReader = (view: Window, root: Element) => {
  const ordersOf = once((element) => ordersInHtml(element.innerHTML));
  const traitsOf = once((element) => traitsFrom(element, view.getComputedStyle(element)));
  const ordersAround: (element: Element) => string = once((element) => {
    const { direction, override } = traitsOf(element);
    const { parentElement } = element;
    return ordersIn(direction + override + (parentElement ? ordersAround(parentElement) : ""));
  });
  /** Mit `display: contents` hat ein Element keinen eigenen Kasten; sein Text steht in dem um es herum. */
  const hasBox: (element: Element) => boolean = once((element) =>
    view.getComputedStyle(element).display === "contents" && element.parentElement
      ? hasBox(element.parentElement)
      : element.checkVisibility({ opacityProperty: true }),
  );
  /**
   * Ob der eigene Text eines Elements zu sehen ist: nicht, was die Mail mit `display: none`,
   * `visibility: hidden`, `opacity: 0` oder `font-size: 0` versteckt; es trüge sonst den gezeigten Host
   * zum echten weiter. Schriftgröße und `visibility` zählen am Element selbst, nicht um es herum.
   */
  const shows = once((element) => {
    const { fontSize, visibility } = view.getComputedStyle(element);
    return Number.parseFloat(fontSize) !== 0 && visibility === "visible" && hasBox(element);
  });

  return (link: Element) => {
    // A link not laid out yet (in a closed `<details>`) counts with all its text; so does every
    // link in a browser without `checkVisibility` (Safari before 17.4).
    const countsAll = !link.checkVisibility?.();
    // Steht etwas von rechts nach links in einem eigenen Element, kann es unsichtbar sein.
    const marksAll = hasRtlInside(link.textContent ?? "");
    const read = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.nodeValue ?? "";
        return countsAll || !node.parentElement || shows(node.parentElement)
          ? text
          : orderingOnly(text);
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const element = node as Element;
      if (element.localName === "br") return "\n";
      const inner = [...element.childNodes].map(read).join("");
      return element === link ? inner : asCharacters(traitsOf(element), inner, marksAll);
    };
    const inside = [...link.querySelectorAll("*")].map((element) => traitsOf(element).direction);
    return readInOrder(read(link), ordersOf(root) + ordersAround(link) + inside.join(""));
  };
};
