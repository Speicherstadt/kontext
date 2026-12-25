/**
 * Die Icons, die eine Startseite nennt (`<link rel="icon">`, `rel="apple-touch-icon"`), das am besten
 * passende zuerst. Die Seite schreibt ein Fremder: Jedes Tag wird einmal gelesen und nur bis zu einer
 * festen Länge, damit keine Seite den Server lange rechnen lässt. Rein.
 */

const MAX_TAG = 1000;
/** Groß genug für das größte Bild der App auf einem scharfen Bildschirm. */
const WANTED = 96;
/** Angenommen, wenn `sizes` fehlt: Touch-Icons sind meist 180 px groß, Favicons klein. */
const [TOUCH_SIDE, FAVICON_SIDE] = [180, 32];

const attributesOf = (tag: string): Map<string, string> =>
  new Map(
    [...tag.matchAll(/(?<![a-z-])([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)].map(
      ([, name = "", double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare ?? ""],
    ),
  );

type Icon = { url: URL; side: number; touch: boolean };

const iconIn = (tag: string, page: URL): Icon[] => {
  const attributes = attributesOf(tag);
  const rel = (attributes.get("rel") ?? "").toLowerCase().split(/\s+/);
  const touch = rel.some((word) => word.startsWith("apple-touch-icon"));
  if (!touch && !rel.includes("icon")) return [];
  const href = attributes.get("href");
  const url = href ? URL.parse(href.replaceAll("&amp;", "&"), page) : null;
  if (url?.protocol !== "https:" || /\.svg$/i.test(url.pathname)) return [];
  if (/svg/i.test(attributes.get("type") ?? "")) return [];
  const side = Number.parseInt(attributes.get("sizes") ?? "", 10);
  return [{ url, touch, side: side || (touch ? TOUCH_SIDE : FAVICON_SIDE) }];
};

/**
 * Groß genug vor zu klein. Unter den großen erst Touch-Icons, die meist deckend sind (ein weißes,
 * durchsichtiges Favicon sähe man auf Weiß nicht), dann das kleinste; unter den kleinen das größte.
 */
const byFit = (a: Icon, b: Icon): number => {
  const [bigA, bigB] = [a.side >= WANTED, b.side >= WANTED];
  if (bigA !== bigB) return bigA ? -1 : 1;
  if (!bigA) return b.side - a.side;
  return a.touch === b.touch ? a.side - b.side : a.touch ? -1 : 1;
};

export const iconLinks = (html: string, page: URL): URL[] =>
  html
    .split(/<link\b/i)
    .slice(1)
    .flatMap((rest) => iconIn(rest.slice(0, MAX_TAG).split(">", 1)[0] ?? "", page))
    .sort(byFit)
    .map(({ url }) => url);
