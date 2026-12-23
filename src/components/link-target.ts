/**
 * Welche Links geprüft werden, wohin sie führen und was an ihnen auffällt: der Teil von
 * link-guard.tsx, der nur liest. Das Urteil fällt lib/link-check.ts.
 */
import { inspectLink, type LinkTarget, uncheckedLink } from "@/lib/link-check";
import { readLink, type Surroundings, textOf } from "./link-text";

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
 * Das Ziel eines Links in einer Mail. Kann sein Text in einer anderen Reihenfolge zu sehen sein, als
 * er geprüft wird, gilt er als nicht einzuschätzen.
 */
export const targetOf = (link: Element, surroundings?: Surroundings): LinkTarget | null => {
  const href = hrefOf(link);
  return orUnchecked(href, () => {
    const { readings, mayDiffer } = readLink(link, surroundings);
    const targets = readings.map((text) => checkLink(href, text));
    const target = targets.find((read) => read?.warning) ?? targets[0] ?? null;
    return target && !target.warning && mayDiffer ? uncheckedLink(href) : target;
  });
};

/** Das Ziel eines `ForeignLink`; seinen Text ordnet die App selbst (`linkLabel`). */
const foreignTargetOf = (link: Element) =>
  orUnchecked(hrefOf(link), () => checkLink(hrefOf(link), textOf(link)));

/** Welche Links beobachtet werden, und wie sich ihr Ziel liest. */
export type Watched = { links: string; targetOf: (link: Element) => LinkTarget | null };

export const MAIL_LINKS: Watched = { links: LINKS, targetOf: (link) => targetOf(link) };
export const FOREIGN_LINKS: Watched = { links: `[${FOREIGN_LINK}]`, targetOf: foreignTargetOf };
