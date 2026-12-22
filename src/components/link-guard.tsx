/**
 * Links in the mail's frame: where they lead shows in a status line while the pointer or the
 * keyboard is on one, and a suspicious one (lib/link-check.ts) asks before it opens. The frame
 * runs no scripts; its document is the app's own (`allow-same-origin`), so the listeners sit in
 * the app and are set again on every load of the frame. A click, Enter on a focused link, a tap
 * and Ctrl-, Shift- or middle-click all arrive as `click` or `auxclick`, which stops the link. A
 * right-click or the context-menu key opens Kontext's own menu for the link (link-menu.tsx); a
 * finger's long press on a suspicious link opens none.
 */
import { type RefObject, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { isFingerPress, isMenuRequest, menuPlace } from "@/components/ui/context-menu";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { linkWarningStyle } from "@/lib/html";
import {
  inspectLink,
  LINK_WARNING,
  type LinkTarget,
  type LinkWarning,
  uncheckedLink,
} from "@/lib/link-check";
import { m } from "@/paraglide/messages";
import type { LinkMenuState } from "./link-menu";
import type { Hovered } from "./link-status";

/** Links in HTML and in SVG, whose `<a>` may carry its target in `xlink:href` (SVG 1.1). */
const LINKS = "a[*|href], area[href]";

const linkOf = (event: Event): Element | null =>
  (event.target as Element | null)?.closest?.(LINKS) ?? null;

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
 * `<details>`) counts with all its text, which `innerText` would give as empty.
 */
const textOf = (link: Element): string => {
  const view = link.ownerDocument.defaultView;
  if (!view || !link.checkVisibility()) return link.textContent ?? "";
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
 * Wohin der Link führt und was an ihm auffällt. Lässt er sich nicht einschätzen, gilt er als
 * auffällig: Er wird markiert und fragt, bevor er öffnet.
 */
const targetOf = (link: Element): LinkTarget | null => {
  const href = hrefOf(link);
  try {
    return inspectLink(href, textOf(link));
  } catch {
    return uncheckedLink(href);
  }
};

type Style = ReturnType<typeof linkWarningStyle>;

const setImportant = (element: Element, style: Record<string, string>) => {
  for (const [name, value] of Object.entries(style))
    (element as HTMLElement).style?.setProperty(name, value, "important");
};

/** Marks a suspicious link, for the eye and for a screen reader; the mail itself stays as it is. */
const markLink = (link: Element, target: LinkTarget, style: Style) => {
  link.setAttribute(LINK_WARNING, "");
  link.setAttribute("aria-description", `${m.mail_link_leads_to()} ${target.host}`);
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
  document: Document,
  frame: HTMLIFrameElement,
  setMenu: (menu: LinkMenuState | null) => void,
) => {
  // let: lebt über die Ereignisse des Dokuments hinweg; Safari auf einem iPad meldet das Menü
  // eines langen Drucks wie ohne Finger, der Druck davor sagt es.
  let fingerPressed = false;
  document.addEventListener("contextmenu", (event) => {
    const link = linkOf(event);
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
    const { left, top } = frame.getBoundingClientRect();
    setMenu({
      place: menuPlace(event, link, { x: left, y: top }),
      link: link as HTMLElement | SVGElement,
      href: hrefOf(link),
      target,
    });
  });
  document.addEventListener("pointerdown", (event) => {
    fingerPressed = event.pointerType === "touch";
    setMenu(null);
  });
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

/** Marks the suspicious links of the frame's document, once it has read them all. */
export const markLinks = (document: Document, style: Style) => {
  const mark = () => {
    for (const link of document.querySelectorAll(LINKS)) markIfSuspicious(link, style);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mark);
  else mark();
};

/** Watches the links of the frame's document: what to show in the status line, what to ask. */
export const watchLinks = (
  document: Document,
  show: (link: Element | null, target: LinkTarget | null) => void,
  ask: (pending: Pending) => void,
) => {
  // Leaving a link under the pointer brings back the one with the keyboard's focus: scrolling
  // moves the page under a resting pointer, which then passes over the mail's text.
  const focused = () => {
    const active = document.activeElement;
    return active?.matches(LINKS) && active.matches(":focus-visible") ? active : null;
  };
  const showLink = (link: Element | null) => show(link, link && targetOf(link));
  // A finger has no hover; a tap on a link would leave the line standing.
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    showLink(linkOf(event) ?? focused());
  });
  document.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) showLink(focused());
  });
  document.addEventListener("focusin", (event) => {
    const link = linkOf(event);
    if (link?.matches(":focus-visible")) showLink(link);
  });
  document.addEventListener("focusout", () => show(null, null));
  const stop = (event: MouseEvent) => {
    // auxclick also comes for the right button, which opens the menu, not the link.
    if (event.type === "auxclick" && event.button !== 1) return;
    const link = linkOf(event);
    const target = link && targetOf(link);
    if (!link || !target?.warning) return;
    event.preventDefault();
    if (event.type !== "dragstart") ask({ href: hrefOf(link), target });
  };
  document.addEventListener("click", stop);
  document.addEventListener("auxclick", stop);
  // Dragged into the tab bar, a link would open without a click.
  document.addEventListener("dragstart", stop);
};

/** The frame's documents already watched; every new `srcDoc` brings a new one. */
const watched = new WeakSet<Document>();

/**
 * The status line's target and the link waiting for an answer, for the frame `frame` showing
 * `source` (its `srcDoc`).
 */
export const useLinkGuard = (
  frame: RefObject<HTMLIFrameElement | null>,
  source: string,
  dark: boolean,
) => {
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [menu, setMenu] = useState<LinkMenuState | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element || !source) return;
    // let: lebt über die Ereignisse hinweg bis zum Aufräumen; der Link, für den die Zeile steht,
    // neu gemessen, wenn die Leseansicht unter ihm scrollt.
    let shown: { link: Element; target: LinkTarget } | null = null;
    const show = (link: Element | null, target: LinkTarget | null) => {
      shown = link && target ? { link, target } : null;
      const { left, top, width } = element.getBoundingClientRect();
      // Ein Stück je Zeile: Die Hülle eines umbrochenen Links reicht über fast die ganze Mail (#505).
      const pieces = [...(link?.getClientRects() ?? [])].map((piece) => ({
        left: left + piece.left,
        top: top + piece.top,
        right: left + piece.right,
        bottom: top + piece.bottom,
      }));
      setHovered(link && target ? { target, left, width, pieces } : null);
    };
    // Mausrad oder Scrollbalken bewegen den Link ohne pointerover oder focusin (#479).
    const measureAgain = () => {
      if (shown) show(shown.link, shown.target);
    };
    const watch = () => {
      const document = element.contentDocument;
      if (document?.URL !== "about:srcdoc" || watched.has(document)) return;
      shown = null;
      setHovered(null);
      setMenu(null);
      // Erst die Listener, dann gilt das Dokument als beobachtet, zuletzt die Markierung: Ein
      // Link fragt schon nach, bevor er markiert ist.
      watchLinks(document, show, setPending);
      watchMenu(document, element, setMenu);
      watched.add(document);
      markLinks(document, linkWarningStyle(dark));
    };
    // Not on the frame's `load`: it waits for every image, and one that never arrives would
    // leave the links unguarded. The new document is looked for in each frame until it is
    // there; its listeners work while it still loads.
    const before = element.contentDocument;
    const stale = before && watched.has(before) ? before : null;
    // let: die zuletzt angeforderte Suche im nächsten Bild; lebt über die Bilder hinweg, bis das
    // Aufräumen sie abbricht.
    let request = 0;
    const look = () => {
      watch();
      const document = element.contentDocument;
      if (!document || document === stale || !watched.has(document))
        request = requestAnimationFrame(look);
    };
    look();
    // Capture: Es scrollt die Leseansicht, nicht das Fenster, und `scroll` steigt nicht auf.
    window.addEventListener("scroll", measureAgain, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener("scroll", measureAgain, { capture: true });
    };
  }, [frame, source, dark]);

  return {
    hovered,
    pending,
    ask: setPending,
    close: () => setPending(null),
    menu,
    closeMenu: () => setMenu(null),
  };
};

const reason = (warning: LinkWarning): string => {
  switch (warning.kind) {
    case "mismatch":
      return m.mail_link_mismatch({ shown: warning.shown });
    case "credentials":
      return m.mail_link_credentials();
    case "ip":
      return m.mail_link_ip();
    case "script":
      return m.mail_link_script();
    case "unchecked":
      return m.mail_link_unchecked();
  }
};

/** "Link öffnen?" before a suspicious link: the reason, the real domain large; cancel is the default. */
export const LinkDialog = ({
  pending,
  onClose,
}: {
  pending: Pending | null;
  onClose: () => void;
}) => {
  const target = pending?.target;
  return (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={m.mail_link_open()}
      description={target?.warning ? reason(target.warning) : undefined}
    >
      {target ? (
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{m.mail_link_leads_to()}</span>
          <span className="text-[22px] font-semibold break-all text-danger">{target.host}</span>
          <span className="font-mono text-[12px] break-all text-muted">
            {target.before}
            {target.host}
            {target.after}
          </span>
        </div>
      ) : null}
      <DialogActions>
        <Button
          variant="ghost"
          onClick={() => {
            if (pending) openLink(pending.href);
            onClose();
          }}
        >
          {m.mail_link_open_anyway()}
        </Button>
        <Button variant="primary" autoFocus onClick={onClose}>
          {m.mail_link_cancel()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
