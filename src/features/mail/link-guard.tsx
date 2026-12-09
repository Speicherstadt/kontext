/**
 * Links in the mail's frame: where they lead shows in a status line while the pointer or the
 * keyboard is on one, and a suspicious one (lib/link-check.ts) asks before it opens. The frame
 * runs no scripts; its document is the app's own (`allow-same-origin`), so the listeners sit in
 * the app and are set again on every load of the frame. A click, Enter on a focused link, a tap
 * and Ctrl-, Shift- or middle-click all arrive as `click` or `auxclick`, which stops the link. A
 * right-click or the context-menu key opens Kontext's own menu for the link (link-menu.tsx).
 */
import { AlertTriangle } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isMenuRequest, menuPlace } from "@/components/ui/context-menu";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { linkWarningStyle } from "@/lib/html";
import { inspectLink, LINK_WARNING, type LinkTarget, type LinkWarning } from "@/lib/link-check";
import { m } from "@/paraglide/messages";
import type { LinkMenuState } from "./link-menu";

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

const targetOf = (link: Element) => inspectLink(hrefOf(link), textOf(link));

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
  // Safari on an iPad sends the menu's event of a long press as from no finger; the press says it.
  let fingerPressed = false;
  document.addEventListener("contextmenu", (event) => {
    const link = linkOf(event);
    const target = link && targetOf(link);
    if (!link || !target || !isMenuRequest(event, fingerPressed)) return;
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

/** Watches the links of the frame's document: what to show in the status line, what to ask. */
const watchLinks = (
  document: Document,
  show: (link: Element | null, target: LinkTarget | null) => void,
  ask: (pending: Pending) => void,
  style: Style,
) => {
  const mark = () => {
    for (const link of document.querySelectorAll(LINKS)) {
      const target = targetOf(link);
      if (target?.warning) markLink(link, target, style);
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mark);
  else mark();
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

/** Ein Rechteck im Fenster. */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Was die Statuszeile zeigt und wo: unter dem Rahmen der Mail (`left`, `width`), nicht über dem
 * Link (`link`, im Fenster).
 */
export type Hovered = { target: LinkTarget; left: number; width: number; link: Box };

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Abstand zwischen Link und ausgewichener Zeile, damit sie nicht am Link klebt. */
const GAP = 8;

/** Der Platz rechts neben dem Link (mit `GAP`) bis zum rechten Rand der Mail. */
export const roomRight = ({ left, width, link }: Hovered) => left + width - link.right - GAP;

/**
 * Ob die Zeile (`line`, links unter der Mail) nach rechts ausweicht: wenn sie links den Link
 * verdeckt und rechts Platz hat (WCAG 2.2, SC 2.4.11), wie Chromiums Statusblase vor dem Mauszeiger
 * (`AvoidMouse` in status_bubble_views.cc). Einem Link so breit wie die Mail weicht sie nicht
 * aus; den scrollt der Browser beim Tabben über sie (`scroll-padding-bottom` der Leseansicht).
 * Rechts wird sie höchstens so breit wie der Platz neben dem Link (`roomRight`): Ein langes Ziel
 * machte sie sonst so breit wie die Mail. Schmaler als ein Drittel der Mail wird sie dafür nicht,
 * so breit wie Chromiums Statusblase (`GetStandardStatusBubbleWidth`).
 */
export const movesRight = (hovered: Hovered, line: Box): boolean => {
  // Keine Kopie mit `...`: Die Seiten eines DOMRect sind Getter, die sie nicht mitnimmt.
  const { top, bottom } = line;
  const size = line.right - line.left;
  const atLeft = { top, bottom, left: hovered.left, right: hovered.left + size };
  return overlaps(atLeft, hovered.link) && roomRight(hovered) >= Math.min(size, hovered.width / 3);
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
    const watch = () => {
      const document = element.contentDocument;
      if (document?.URL !== "about:srcdoc" || watched.has(document)) return;
      watched.add(document);
      setHovered(null);
      setMenu(null);
      const show = (link: Element | null, target: LinkTarget | null) => {
        const { left, top, width } = element.getBoundingClientRect();
        const box = link?.getBoundingClientRect();
        setHovered(
          target && box
            ? {
                target,
                left,
                width,
                link: {
                  left: left + box.left,
                  top: top + box.top,
                  right: left + box.right,
                  bottom: top + box.bottom,
                },
              }
            : null,
        );
      };
      watchLinks(document, show, setPending, linkWarningStyle(dark));
      watchMenu(document, element, setMenu);
    };
    // Not on the frame's `load`: it waits for every image, and one that never arrives would
    // leave the links unguarded. The new document is looked for in each frame until it is
    // there; its listeners work while it still loads.
    const before = element.contentDocument;
    const stale = before && watched.has(before) ? before : null;
    let request = 0;
    const look = () => {
      watch();
      const document = element.contentDocument;
      if (!document || document === stale || !watched.has(document))
        request = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(request);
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

/**
 * The host as it stands out in the status line and atop the link's menu: red when suspicious, and
 * a host too long for its room keeps its end, where the domain is.
 */
export const LinkHost = ({
  target,
  className = "",
}: {
  target: LinkTarget;
  className?: string;
}) => (
  <span
    dir="rtl"
    className={`min-w-0 truncate font-semibold ${target.warning ? "text-danger" : "text-fg"} ${className}`}
  >
    <bdi dir="ltr">{target.host}</bdi>
  </span>
);

/**
 * At the bottom of the window, under the mail, like a browser's status bubble: under the frame's
 * end it would cover a short mail's last line. Over the link itself it moves to the mail's right
 * edge (`movesRight`). The host never gives way: path and scheme shrink
 * first, and a host too long for the line keeps its end, where the domain is (as Chromium's
 * `ElideUrl` does). Seen, not read out: a suspicious link says so itself (`aria-description`).
 */
export const LinkStatus = ({ hovered }: { hovered: Hovered | null }) => {
  const line = useRef<HTMLDivElement>(null);
  // Das Ziel, für das die Zeile rechts steht. Ein neues misst sie erst links in voller Breite,
  // nicht in der schmaleren rechts für das vorige.
  const [right, setRight] = useState<Hovered | null>(null);
  // Gemessen vor dem Zeichnen: Die Breite der Zeile hängt am Ziel.
  useLayoutEffect(() => {
    if (hovered && line.current && movesRight(hovered, line.current.getBoundingClientRect()))
      setRight(hovered);
  }, [hovered]);
  if (!hovered) return null;
  const moved = right === hovered;
  const { before, after, warning } = hovered.target;
  return (
    <div
      ref={line}
      aria-hidden="true"
      className="pointer-events-none fixed bottom-[calc(8px+env(safe-area-inset-bottom))] z-30 flex items-center overflow-hidden rounded-md border border-border bg-bg px-2 py-1 font-mono text-[12px] whitespace-nowrap text-muted shadow-sm"
      style={{
        // `right` zählt wie `fixed` vom Rand des Fensters ohne Scrollbalken.
        ...(moved
          ? {
              right: document.documentElement.clientWidth - hovered.left - hovered.width,
              maxWidth: roomRight(hovered),
            }
          : { left: hovered.left, maxWidth: hovered.width }),
      }}
    >
      {warning ? <AlertTriangle size={12} className="mr-1 shrink-0 text-danger" /> : null}
      <span className="min-w-0 truncate">{before}</span>
      <LinkHost
        target={hovered.target}
        // Beside the warning sign (12px and its 4px margin) the host has that much less room.
        className={`shrink-0 ${warning ? "max-w-[calc(100%-16px)]" : "max-w-full"}`}
      />
      <span className="min-w-0 shrink-[100] truncate">{after}</span>
    </div>
  );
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
