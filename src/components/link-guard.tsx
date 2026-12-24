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
import { LINK_WARNING, type LinkTarget } from "@/lib/link-check";
import { m } from "@/paraglide/messages";
import type { LinkMenuState } from "./link-menu";
import { type Box, type Hovered, overlaps } from "./link-status";
import { FOREIGN_LINKS, hrefOf, LINKS, MAIL_LINKS, mailTargets, type Watched } from "./link-target";

/** Worin Links beobachtet werden: das Dokument eines Frames oder ein Element der Seite. */
export type LinkRoot = (Document | Element) & GlobalEventHandlers;

const documentOf = (root: LinkRoot): Document => root.ownerDocument ?? (root as Document);

const linkOf = (event: Event, links: string): Element | null =>
  (event.target as Element | null)?.closest?.(links) ?? null;

type Style = ReturnType<typeof linkWarningStyle>;

const setImportant = (element: Element, style: Record<string, string>) => {
  for (const [name, value] of Object.entries(style))
    (element as HTMLElement).style?.setProperty(name, value, "important");
};

/** Was ein Screenreader zu einem auffälligen Link sagt. */
export const warningText = (target: LinkTarget) => `${m.mail_link_leads_to()} ${target.host}`;

/**
 * The line does not reach into an inline-block (a mail's usual button), a float or what is
 * positioned (CSS Text Decoration 3, 2.1.2): these get it themselves.
 */
const apartFromLine = (link: Element): Element[] => {
  const view = link.ownerDocument.defaultView;
  return [...link.querySelectorAll("*")].filter((element) => {
    const computed = view?.getComputedStyle(element);
    return (
      computed &&
      (/^inline-/.test(computed.display) ||
        computed.float !== "none" ||
        ["absolute", "fixed"].includes(computed.position))
    );
  });
};

/** Marks a suspicious link, for the eye and for a screen reader; the mail itself stays as it is. */
const markLink = (link: Element, target: LinkTarget, apart: Element[], style: Style) => {
  link.setAttribute(LINK_WARNING, "");
  link.setAttribute("aria-description", warningText(target));
  for (const element of [link, ...apart]) setImportant(element, style.link);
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
  { links, targetsIn }: Watched = MAIL_LINKS,
) => {
  // let: lebt über die Ereignisse des Dokuments hinweg; Safari auf einem iPad meldet das Menü
  // eines langen Drucks wie ohne Finger, der Druck davor sagt es.
  let fingerPressed = false;
  const onMenu = (event: MouseEvent) => {
    const link = linkOf(event, links);
    const target = link && targetsIn(root)(link);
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

/** Der Wert, oder null, wenn er sich nicht ermitteln lässt. */
const attempt = <T,>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};

/** Marks the suspicious links in `root`, once its document has read them all. */
export const markLinks = (root: LinkRoot, style: Style) => {
  const document = documentOf(root);
  const mark = () => {
    const targetOf = mailTargets(root);
    // Erst alle lesen, dann schreiben: Nach jeder Markierung rechnete der Browser die Stile neu.
    const suspicious = [...root.querySelectorAll(LINKS)].flatMap((link) => {
      const target = targetOf(link);
      return target?.warning
        ? [{ link, target, apart: attempt(() => apartFromLine(link)) ?? [] }]
        : [];
    });
    // Jeder Link für sich: Lässt sich einer nicht markieren, fragt der Klick auf ihn trotzdem nach.
    for (const { link, target, apart } of suspicious)
      attempt(() => markLink(link, target, apart, style));
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mark);
  else mark();
};

/** Eine Stelle, in den Koordinaten eines Dokuments oder des Fensters. */
type Point = { x: number; y: number };

/**
 * Meldet, wohin sich die Maus bewegt: Liegen die Stücke eines Links eng übereinander, kommt beim
 * Wechsel zwischen ihnen kein `pointerover`.
 */
const watchPointer = (root: LinkRoot, move: (pointer: Point) => void, signal?: AbortSignal) => {
  const onMove = ({ pointerType, clientX, clientY }: PointerEvent) => {
    if (pointerType !== "touch") move({ x: clientX, y: clientY });
  };
  root.addEventListener("pointermove", onMove, { signal });
};

/** Watches the links in `root`: what to show in the status line, what to ask. */
export const watchLinks = (
  root: LinkRoot,
  /** `pointer`: wo die Maus auf dem Link steht; fehlt bei Tastaturfokus. */
  show: (link: Element | null, target: LinkTarget | null, pointer?: Point) => void,
  ask: (pending: Pending) => void,
  signal?: AbortSignal,
  { links, targetsIn }: Watched = MAIL_LINKS,
) => {
  // Leaving a link under the pointer brings back the one with the keyboard's focus: scrolling
  // moves the page under a resting pointer, which then passes over the mail's text.
  const focused = () => {
    const active = documentOf(root).activeElement;
    if (!active || !root.contains(active)) return null;
    return active.matches(links) && active.matches(":focus-visible") ? active : null;
  };
  const showLink = (link: Element | null, pointer?: Point) => {
    const target = link && targetsIn(root)(link);
    if (pointer) show(link, target, pointer);
    else show(link, target);
  };
  const onOver = (event: PointerEvent) => {
    // A finger has no hover; a tap on a link would leave the line standing.
    if (event.pointerType === "touch") return;
    const link = linkOf(event, links);
    if (link) showLink(link, { x: event.clientX, y: event.clientY });
    else showLink(focused());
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
    const target = link && targetsIn(root)(link);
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

const originOf = (frame: Element | null) => frame?.getBoundingClientRect() ?? { left: 0, top: 0 };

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
const piecesOf = (link: Element, frame: Element | null): Box[] => {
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

const pieceAt = (pieces: Box[], { x, y }: Point) =>
  pieces.find(({ left, top, right, bottom }) => left <= x && x < right && top <= y && y < bottom);

const sameBox = (a?: Box, b?: Box) =>
  a?.left === b?.left && a?.top === b?.top && a?.right === b?.right && a?.bottom === b?.bottom;

/**
 * Meldet den Link, für den die Statuszeile steht, und wo er liegt: Links in `box` selbst (`frame`
 * null) stehen schon in den Koordinaten des Fensters, die in einem Frame in seinen. `move` sagt,
 * wohin sich die Maus auf ihm bewegt.
 */
const trackHovered = (
  box: Element,
  frame: Element | null,
  setHovered: Reports["setHovered"],
  signal: AbortSignal,
) => {
  // let: lebt über die Ereignisse hinweg bis zum Aufräumen; der Link, für den die Zeile steht,
  // neu gemessen, wenn die Leseansicht unter ihm scrollt. `pointer` bleibt in den Koordinaten
  // des Fensters: Beim Scrollen ruht die Maus, aber der Frame unter ihr wandert. `pointed` ist das
  // zuletzt gemeldete Stück.
  let shown: { link: Element; target: LinkTarget; pointer?: Point; pointed?: Box } | null = null;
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
    shown = link && target ? { link, target, pointer: pointer && inWindow(pointer) } : null;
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
  // Capture: Es scrollt die Leseansicht, nicht das Fenster, und `scroll` steigt nicht auf.
  window.addEventListener("scroll", measureAgain, { capture: true, passive: true, signal });
  return { show, move };
};

/** The frame's documents already watched; every new `srcDoc` brings a new one. */
const watched = new WeakSet<Document>();

const guardFrame = (
  element: HTMLIFrameElement,
  dark: boolean,
  { setHovered, setPending, setMenu }: Reports,
  signal: AbortSignal,
) => {
  const { show, move } = trackHovered(element, element, setHovered, signal);
  const watch = () => {
    const document = element.contentDocument;
    // Auch mit Anker in der Adresse; davor zeigt der Frame `about:blank`.
    if (!document?.URL.startsWith("about:srcdoc") || watched.has(document)) return;
    show(null, null);
    setMenu(null);
    // Erst die Listener, dann gilt das Dokument als beobachtet, zuletzt die Markierung: Ein
    // Link fragt schon nach, bevor er markiert ist.
    watchLinks(document, show, setPending);
    watchPointer(document, move);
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
  kind = MAIL_LINKS,
) => {
  const { show, move } = trackHovered(element, null, setHovered, signal);
  watchLinks(element, show, setPending, signal, kind);
  watchPointer(element, move, signal);
  watchMenu(element, null, setMenu, signal, kind);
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
        if (root.current) watchElement(root.current, reports, signal, FOREIGN_LINKS);
      },
      [root],
    ),
  );
