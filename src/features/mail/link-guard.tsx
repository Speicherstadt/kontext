/**
 * Links in the mail's frame: where they lead shows in a status line while the pointer or the
 * keyboard is on one, and a suspicious one (lib/link-check.ts) asks before it opens. The frame
 * runs no scripts; its document is the app's own (`allow-same-origin`), so the listeners sit in
 * the app and are set again on every load of the frame. A click, Enter on a focused link, a tap
 * and Ctrl-, Shift- or middle-click all arrive as `click` or `auxclick`, which stops the link.
 */
import { type RefObject, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { inspectLink, LINK_WARNING, type LinkTarget, type LinkWarning } from "@/lib/link-check";
import { m } from "@/paraglide/messages";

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

const targetOf = (link: Element) => inspectLink(hrefOf(link), link.textContent ?? "");

type Pending = { href: string; target: LinkTarget };

/** Watches the links of the frame's document: what to show in the status line, what to ask. */
const watchLinks = (
  document: Document,
  show: (target: LinkTarget | null) => void,
  ask: (pending: Pending) => void,
) => {
  const mark = () => {
    for (const link of document.querySelectorAll(LINKS))
      link.toggleAttribute(LINK_WARNING, Boolean(targetOf(link)?.warning));
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mark);
  else mark();
  // A finger has no hover; a tap on a link would leave the line standing.
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const link = linkOf(event);
    show(link ? targetOf(link) : null);
  });
  document.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) show(null);
  });
  document.addEventListener("focusin", (event) => {
    const link = linkOf(event);
    if (link?.matches(":focus-visible")) show(targetOf(link));
  });
  document.addEventListener("focusout", () => show(null));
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

/** What the status line shows, and where: below the frame's left edge, no wider than it. */
export type Hovered = { target: LinkTarget; left: number; width: number };

/** The frame's documents already watched; every new `srcDoc` brings a new one. */
const watched = new WeakSet<Document>();

/**
 * The status line's target and the link waiting for an answer, for the frame `frame` showing
 * `source` (its `srcDoc`).
 */
export const useLinkGuard = (frame: RefObject<HTMLIFrameElement | null>, source: string) => {
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element || !source) return;
    const watch = () => {
      const document = element.contentDocument;
      if (!document || document.URL !== "about:srcdoc" || watched.has(document)) return;
      watched.add(document);
      setHovered(null);
      const show = (target: LinkTarget | null) => {
        const { left, width } = element.getBoundingClientRect();
        setHovered(target && { target, left, width });
      };
      watchLinks(document, show, setPending);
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
  }, [frame, source]);

  return { hovered, pending, close: () => setPending(null) };
};

/**
 * At the bottom of the window, under the mail, like a browser's status bubble: under the frame's
 * end it would cover a short mail's last line. Seen, not read out (the link says it itself).
 */
export const LinkStatus = ({ hovered }: { hovered: Hovered | null }) =>
  hovered ? (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed bottom-2 z-30 truncate rounded-md border border-border bg-bg px-2 py-1 font-mono text-[12px] text-muted shadow-sm"
      style={{ left: hovered.left, maxWidth: hovered.width }}
    >
      {hovered.target.before}
      <span
        className={hovered.target.warning ? "font-semibold text-danger" : "font-semibold text-fg"}
      >
        {hovered.target.host}
      </span>
      {hovered.target.after}
    </div>
  ) : null;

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
          <span className="text-[22px] font-semibold break-all">{target.host}</span>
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
            if (pending) window.open(pending.href, "_blank", "noopener,noreferrer");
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
