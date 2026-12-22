/**
 * Links in the mail's frame: where they lead shows in a status line while the pointer or the
 * keyboard is on one, and a suspicious one (lib/link-check.ts) asks before it opens. The frame
 * runs no scripts; its document is the app's own (`allow-same-origin`), so the listeners sit in
 * the app and are set again for every document the frame loads. A click, Enter on a focused link, a tap
 * and Ctrl-, Shift- or middle-click all arrive as `click` or `auxclick`, which stops the link. A
 * right-click or the context-menu key opens Kontext's own menu for the link (link-menu.tsx); a
 * finger's long press on a suspicious link opens none. Links the app itself draws from a text (an
 * event's notes, a chat message: foreign-link.tsx) are watched the same way, in the page instead of
 * a frame.
 */
import { type RefObject, useCallback, useEffect, useState } from "react";
import { isFingerPress, isMenuRequest, menuPlace } from "@/components/ui/context-menu";
import { linkWarningStyle } from "@/lib/html";
import { inspectLink, LINK_WARNING, type LinkTarget, uncheckedLink } from "@/lib/link-check";
import { m } from "@/paraglide/messages";
import type { LinkMenuState } from "./link-menu";
import type { Hovered } from "./link-status";

/** Worin Links beobachtet werden: das Dokument eines Frames oder ein Element der Seite. */
export type LinkRoot = Node & ParentNode & GlobalEventHandlers;

const documentOf = (root: LinkRoot): Document => root.ownerDocument ?? (root as Document);

/** Links in HTML and in SVG, whose `<a>` may carry its target in `xlink:href` (SVG 1.1). */
const LINKS = "a[*|href], area[href]";

/** Zeichnet die App einen fremden Link neben ihren eigenen, trägt er dieses Merkmal (foreign-link.tsx). */
export const FOREIGN_LINK = "data-foreign-link";

const linkOf = (event: Event, links: string): Element | null =>
  (event.target as Element | null)?.closest?.(links) ?? null;

/**
 * The link's absolute target. Not `.href`: in SVG that is an SVGAnimatedString, no URL. `href`
 * goes before `xlink:href`, as in SVG 2.
 */
const hrefOf = (link: Element): string => {
  const href =
    link.getAttribute("href") ?? link.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "";
  try {
    return new URL(href, link.baseURI).href;
  } catch {
    return href;
  }
};

/** A box that starts a line of its own, where `innerText` breaks the text. */
const breaksLine = (display: string) => !display.startsWith("inline") && display !== "contents";

/**
 * The text one sees, in HTML and in SVG (which has no `innerText`): without what the mail hid
 * with `display: none`, `visibility: hidden`, `opacity: 0` or `font-size: 0`, a text that would
 * otherwise carry the shown host on to the real one. A link not laid out yet (in a closed
 * `<details>`) counts with all its text, which `innerText` would give as empty; so does every link
 * in a browser without `checkVisibility` (Safari before 17.4).
 */
const textOf = (link: Element): string => {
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

/**
 * Die eigene Adresse dieser Instanz, auch eine IP-Adresse oder eine Domain in gemischter Schrift,
 * steht schon in der Adresszeile: Daran fällt nichts auf.
 */
const isOwnAddress = (href: string, { warning }: LinkTarget) =>
  (warning?.kind === "ip" || warning?.kind === "script") &&
  new URL(href).origin === window.location.origin;

/**
 * Wohin ein Link mit diesem Text führt und was an ihm auffällt. Lässt er sich nicht einschätzen,
 * gilt er als auffällig: Er wird markiert und fragt, bevor er öffnet.
 */
export const checkLink = (href: string, text: string): LinkTarget | null => {
  try {
    const target = inspectLink(href, text);
    return target && isOwnAddress(href, target) ? { ...target, warning: null } : target;
  } catch {
    return uncheckedLink(href);
  }
};

const targetOf = (link: Element) => checkLink(hrefOf(link), textOf(link));

type Style = ReturnType<typeof linkWarningStyle>;

const setImportant = (element: Element, style: Record<string, string>) => {
  for (const [name, value] of Object.entries(style))
    (element as HTMLElement).style?.setProperty(name, value, "important");
};

/** Was ein Screenreader zu einem auffälligen Link sagt. */
export const warningText = (target: LinkTarget) => `${m.mail_link_leads_to()} ${target.host}`;

/** Marks a suspicious link, for the eye and for a screen reader; the mail itself stays as it is. */
const markLink = (link: Element, target: LinkTarget, style: Style) => {
  link.setAttribute(LINK_WARNING, "");
  link.setAttribute("aria-description", warningText(target));
  setImportant(link, style.link);
  // The line does not reach into an inline-block (a mail's usual button), a float or what is
  // positioned (CSS Text Decoration 3, 2.1.2): these get it themselves.
  const view = link.ownerDocument.defaultView;
  for (const element of link.querySelectorAll("*")) {
    const computed = view?.getComputedStyle(element);
    if (
      computed &&
      (/^inline-/.test(computed.display) ||
        computed.float !== "none" ||
        ["absolute", "fixed"].includes(computed.position))
    )
      setImportant(element, style.link);
  }
  for (const image of link.querySelectorAll("img")) setImportant(image, style.image);
};

export type Pending = { href: string; target: LinkTarget };

/** Opens a link's target in a new tab, the mail's page kept out of its reach. */
export const openLink = (href: string) => window.open(href, "_blank", "noopener,noreferrer");

/**
 * The menu for a link, instead of the browser's: there "Open in new tab" would pass the question
 * before a suspicious link by. A click into the mail closes it; that click never reaches the page
 * the menu lies in.
 */
export const watchMenu = (
  root: LinkRoot,
  /** Der Frame, in dem die Links liegen; null für Links der Seite selbst. */
  frame: HTMLIFrameElement | null,
  setMenu: (menu: LinkMenuState | null) => void,
  signal?: AbortSignal,
  links = LINKS,
) => {
  // let: lebt über die Ereignisse des Dokuments hinweg; Safari auf einem iPad meldet das Menü
  // eines langen Drucks wie ohne Finger, der Druck davor sagt es.
  let fingerPressed = false;
  const onMenu = (event: MouseEvent) => {
    const link = linkOf(event, links);
    const target = link && targetOf(link);
    if (!link || !target) return;
    // A finger's long press keeps the system's menu, except on a suspicious link: there its "Open
    // in new tab" (Chrome on Android, Windows with touch) would pass the question by as well.
    if (target.warning && isFingerPress(event, fingerPressed)) {
      event.preventDefault();
      return;
    }
    if (!isMenuRequest(event, fingerPressed)) return;
    event.preventDefault();
    const { left, top } = frame?.getBoundingClientRect() ?? { left: 0, top: 0 };
    setMenu({
      place: menuPlace(event, link, { x: left, y: top }),
      link: link as HTMLElement | SVGElement,
      href: hrefOf(link),
      target,
    });
  };
  const onPress = (event: PointerEvent) => {
    fingerPressed = event.pointerType === "touch";
    setMenu(null);
  };
  root.addEventListener("contextmenu", onMenu, { signal });
  root.addEventListener("pointerdown", onPress, { signal });
};

/** Markiert den Link, wenn er auffällig ist; ob das gelang, bleibt bei diesem einen Link. */
const markIfSuspicious = (link: Element, style: Style) => {
  try {
    const target = targetOf(link);
    if (target?.warning) markLink(link, target, style);
  } catch {
    // Jeder Link für sich: Die übrigen werden geprüft, und der Klick auf diesen fragt weiter nach.
  }
};

/** Marks the suspicious links in `root`, once its document has read them all. */
export const markLinks = (root: LinkRoot, style: Style) => {
  const mark = () => {
    for (const link of root.querySelectorAll(LINKS)) markIfSuspicious(link, style);
  };
  const document = documentOf(root);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mark);
  else mark();
};

/** Watches the links in `root`: what to show in the status line, what to ask. */
export const watchLinks = (
  root: LinkRoot,
  show: (link: Element | null, target: LinkTarget | null) => void,
  ask: (pending: Pending) => void,
  signal?: AbortSignal,
  links = LINKS,
) => {
  // Leaving a link under the pointer brings back the one with the keyboard's focus: scrolling
  // moves the page under a resting pointer, which then passes over the mail's text.
  const focused = () => {
    const active = documentOf(root).activeElement;
    if (!active || !root.contains(active)) return null;
    return active.matches(links) && active.matches(":focus-visible") ? active : null;
  };
  const showLink = (link: Element | null) => show(link, link && targetOf(link));
  const onOver = (event: PointerEvent) => {
    // A finger has no hover; a tap on a link would leave the line standing.
    if (event.pointerType !== "touch") showLink(linkOf(event, links) ?? focused());
  };
  const onOut = (event: PointerEvent) => {
    if (!root.contains(event.relatedTarget as Node | null)) showLink(focused());
  };
  const onFocus = (event: FocusEvent) => {
    const link = linkOf(event, links);
    if (link?.matches(":focus-visible")) showLink(link);
  };
  const stop = (event: MouseEvent) => {
    // auxclick also comes for the right button, which opens the menu, not the link.
    if (event.type === "auxclick" && event.button !== 1) return;
    const link = linkOf(event, links);
    const target = link && targetOf(link);
    if (!link || !target?.warning) return;
    event.preventDefault();
    if (event.type !== "dragstart") ask({ href: hrefOf(link), target });
  };
  root.addEventListener("pointerover", onOver, { signal });
  root.addEventListener("pointerout", onOut, { signal });
  root.addEventListener("focusin", onFocus, { signal });
  root.addEventListener("focusout", () => show(null, null), { signal });
  root.addEventListener("click", stop, { signal });
  root.addEventListener("auxclick", stop, { signal });
  // Dragged into the tab bar, a link would open without a click.
  root.addEventListener("dragstart", stop, { signal });
};

/** Wohin die Beobachtung meldet: Ziel für die Statuszeile, Rückfrage, Menü. */
type Reports = {
  setHovered: (hovered: Hovered | null) => void;
  setPending: (pending: Pending) => void;
  setMenu: (menu: LinkMenuState | null) => void;
};

/**
 * Meldet den Link, für den die Statuszeile steht, und wo er liegt: Links in `box` selbst (`frame`
 * null) stehen schon in den Koordinaten des Fensters, die in einem Frame in seinen.
 */
const trackHovered = (
  box: Element,
  frame: Element | null,
  setHovered: Reports["setHovered"],
  signal: AbortSignal,
) => {
  // let: lebt über die Ereignisse hinweg bis zum Aufräumen; der Link, für den die Zeile steht,
  // neu gemessen, wenn die Leseansicht unter ihm scrollt.
  let shown: { link: Element; target: LinkTarget } | null = null;
  const show = (link: Element | null, target: LinkTarget | null) => {
    shown = link && target ? { link, target } : null;
    const { left, width } = box.getBoundingClientRect();
    const origin = frame?.getBoundingClientRect() ?? { left: 0, top: 0 };
    // Ein Stück je Zeile: Die Hülle eines umbrochenen Links reicht über fast die ganze Mail (#505).
    const pieces = [...(link?.getClientRects() ?? [])].map((piece) => ({
      left: origin.left + piece.left,
      top: origin.top + piece.top,
      right: origin.left + piece.right,
      bottom: origin.top + piece.bottom,
    }));
    setHovered(link && target ? { target, left, width, pieces } : null);
  };
  // Mausrad oder Scrollbalken bewegen den Link ohne pointerover oder focusin (#479).
  const measureAgain = () => {
    if (shown) show(shown.link, shown.target);
  };
  // Capture: Es scrollt die Leseansicht, nicht das Fenster, und `scroll` steigt nicht auf.
  window.addEventListener("scroll", measureAgain, { capture: true, passive: true, signal });
  return show;
};

/** The frame's documents already watched; every new `srcDoc` brings a new one. */
const watched = new WeakSet<Document>();

const guardFrame = (
  element: HTMLIFrameElement,
  dark: boolean,
  { setHovered, setPending, setMenu }: Reports,
  signal: AbortSignal,
) => {
  const show = trackHovered(element, element, setHovered, signal);
  const watch = () => {
    const document = element.contentDocument;
    // Auch mit Anker in der Adresse; davor zeigt der Frame `about:blank`.
    if (!document?.URL.startsWith("about:srcdoc") || watched.has(document)) return;
    show(null, null);
    setMenu(null);
    // Erst die Listener, dann gilt das Dokument als beobachtet, zuletzt die Markierung: Ein
    // Link fragt schon nach, bevor er markiert ist.
    watchLinks(document, show, setPending);
    watchMenu(document, element, setMenu);
    watched.add(document);
    // Der Frame kann auch ohne neues `srcDoc` neu laden („Frame neu laden“ im Browser). Legt der
    // Browser die Seite nur zurück (`persisted`), kommt sie mit demselben Dokument wieder.
    const onHide = ({ persisted }: PageTransitionEvent) => (persisted ? undefined : look(document));
    document.defaultView?.addEventListener("pagehide", onHide, { signal });
    markLinks(document, linkWarningStyle(dark));
  };
  // Not only on the frame's `load`: it waits for every image, and one that never arrives would
  // leave the links unguarded. The new document is looked for in each frame until it is
  // there; its listeners work while it still loads.
  const look = (stale: Document | null) => {
    if (signal.aborted) return;
    watch();
    const document = element.contentDocument;
    if (!document || document === stale || !watched.has(document))
      requestAnimationFrame(() => look(stale));
  };
  // Aus- und wieder eingehängt lädt der Frame ebenfalls neu; `load` kommt dann in jedem Fall.
  element.addEventListener("load", watch, { signal });
  const before = element.contentDocument;
  look(before && watched.has(before) ? before : null);
};

const watchElement = (
  element: HTMLElement,
  { setHovered, setPending, setMenu }: Reports,
  signal: AbortSignal,
  links = LINKS,
) => {
  const show = trackHovered(element, null, setHovered, signal);
  watchLinks(element, show, setPending, signal, links);
  watchMenu(element, null, setMenu, signal, links);
};

/** Was zu zeigen ist, solange `watch` meldet; ein neues `watch` löst das alte ab. */
const useReports = (watch: (reports: Reports, signal: AbortSignal) => void) => {
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [menu, setMenu] = useState<LinkMenuState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    watch({ setHovered, setPending, setMenu }, controller.signal);
    return () => controller.abort();
  }, [watch]);

  return {
    hovered,
    pending,
    ask: setPending,
    close: () => setPending(null),
    menu,
    closeMenu: () => setMenu(null),
  };
};

/**
 * The status line's target and the link waiting for an answer, for the frame or the element `ref`
 * showing `source` (a frame's `srcDoc`, an element's text). In an element, a new text needs a new
 * element (`key`): its links are marked once.
 */
export const useLinkGuard = (
  ref: RefObject<HTMLIFrameElement | HTMLElement | null>,
  source: string,
  dark: boolean,
) =>
  useReports(
    useCallback(
      (reports, signal) => {
        const element = ref.current;
        if (!element || !source) return;
        if ("contentDocument" in element) return guardFrame(element, dark, reports, signal);
        watchElement(element, reports, signal);
        markLinks(element, linkWarningStyle(dark));
      },
      [ref, source, dark],
    ),
  );

/**
 * Dasselbe für die `ForeignLink` in `root`, auch die, die später dazukommen; ihre Markierung
 * zeichnen sie selbst.
 */
export const useForeignLinkGuard = (root: RefObject<HTMLElement | null>) =>
  useReports(
    useCallback(
      (reports, signal) => {
        if (root.current) watchElement(root.current, reports, signal, `[${FOREIGN_LINK}]`);
      },
      [root],
    ),
  );
