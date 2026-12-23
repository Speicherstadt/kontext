/**
 * Welche Links geprüft werden, wohin sie führen und was an ihnen auffällt: der Teil von
 * link-guard.tsx, der nur liest. Das Urteil fällt lib/link-check.ts.
 */
import { inspectLink, type LinkTarget, uncheckedLink } from "@/lib/link-check";
import { linkReader } from "./link-text";

/** Links in HTML and in SVG, whose `<a>` may carry its target in `xlink:href` (SVG 1.1). */
export const LINKS = "a[*|href], area[href]";

/** Zeichnet die App einen fremden Link neben ihren eigenen, trägt er dieses Merkmal (foreign-link.tsx). */
export const FOREIGN_LINK = "data-foreign-link";

/**
 * The link's absolute target. Not `.href`: in SVG that is an SVGAnimatedString, no URL. `href`
 * goes before `xlink:href`, as in SVG 2.
 */
export const hrefOf = (link: Element): string => {
  const href =
    link.getAttribute("href") ?? link.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "";
  try {
    return new URL(href, link.baseURI).href;
  } catch {
    return href;
  }
};

/**
 * Die eigene Adresse dieser Instanz, auch eine IP-Adresse oder eine Domain in gemischter Schrift,
 * steht schon in der Adresszeile: Daran fällt nichts auf.
 */
const isOwnAddress = (href: string, { warning }: LinkTarget) =>
  (warning?.kind === "ip" || warning?.kind === "script") &&
  new URL(href).origin === window.location.origin;

/**
 * Lässt sich ein Link nicht lesen oder nicht einschätzen, gilt er als auffällig: Er wird markiert
 * und fragt, bevor er öffnet.
 */
const orUnchecked = (href: string, read: () => LinkTarget | null): LinkTarget | null => {
  try {
    return read();
  } catch {
    return uncheckedLink(href);
  }
};

/** Wohin ein Link mit diesem Text führt und was an ihm auffällt. */
export const checkLink = (href: string, text: string): LinkTarget | null =>
  orUnchecked(href, () => {
    const target = inspectLink(href, text);
    return target && isOwnAddress(href, target) ? { ...target, warning: null } : target;
  });

/**
 * Liest das Ziel der Links in einer Mail. Kann der Text eines Links in einer anderen Reihenfolge zu
 * sehen sein, als er geprüft wird, gilt der Link als nicht einzuschätzen.
 */
export const mailTargets = (root: Document | Element) => {
  const [document, element] =
    "documentElement" in root ? [root, root.documentElement] : [root.ownerDocument, root];
  const read = document.defaultView && linkReader(document.defaultView, element);
  return (link: Element): LinkTarget | null => {
    const href = hrefOf(link);
    return orUnchecked(href, () => {
      const { readings, mayDiffer } = read?.(link) ?? {
        readings: [link.textContent ?? ""],
        mayDiffer: false,
      };
      const targets = readings.map((text) => checkLink(href, text));
      const target = targets.find((found) => found?.warning) ?? targets[0] ?? null;
      return target && !target.warning && mayDiffer ? uncheckedLink(href) : target;
    });
  };
};

/** Welche Links in `root` beobachtet werden, und wie sich ihr Ziel liest, bei jedem Ereignis neu. */
export type Watched = {
  links: string;
  targetsIn: (root: Document | Element) => (link: Element) => LinkTarget | null;
};

export const MAIL_LINKS: Watched = { links: LINKS, targetsIn: mailTargets };

/** Den Text eines `ForeignLink` ordnet die App selbst (`linkLabel`). */
export const FOREIGN_LINKS: Watched = {
  links: `[${FOREIGN_LINK}]`,
  targetsIn: () => (link) => checkLink(hrefOf(link), link.textContent ?? ""),
};
