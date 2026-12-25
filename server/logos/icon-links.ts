/**
 * Die Icons, die eine Startseite nennt (`<link rel="icon">`, `rel="apple-touch-icon"`), das am besten
 * passende zuerst. Die Seite schreibt ein Fremder: Jedes Tag wird einmal gelesen und nur bis zu einer
 * festen Länge, damit keine Seite den Server lange rechnen lässt. Rein.
 */

const MAX_TAG = 1000;
/** Groß genug für das größte Bild der App auf einem scharfen Bildschirm. */
const WANTED = 96;
/** Apples Vorgabe, wenn `sizes` fehlt; ein Favicon ohne Angabe ist meist klein. */
const [TOUCH_SIDE, FAVICON_SIDE] = [180, 32];

const attributesOf = (tag: string): Map<string, string> =>
  new Map(
    [...tag.matchAll(/(?<![a-z-])([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)].map(
      ([, name = "", double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare ?? ""],
    ),
  );

type Icon = { url: URL; side: number };

const iconIn = (tag: string, page: URL): Icon[] => {
  const attributes = attributesOf(tag);
  const rel = (attributes.get("rel") ?? "").toLowerCase().split(/\s+/);
  const touch = rel.some((word) => word.startsWith("apple-touch-icon"));
  if (!touch && !rel.includes("icon")) return [];
  const url = URL.parse((attributes.get("href") ?? "").replaceAll("&amp;", "&"), page);
  if (url?.protocol !== "https:" || /\.svg$/i.test(url.pathname)) return [];
  if (/svg/i.test(attributes.get("type") ?? "")) return [];
  const side = Number.parseInt(attributes.get("sizes") ?? "", 10);
  return [{ url, side: side || (touch ? TOUCH_SIDE : FAVICON_SIDE) }];
};

/** Groß genug vor zu klein; darunter das kleinste große, danach das größte kleine. */
const byFit = (a: Icon, b: Icon): number => {
  const [bigA, bigB] = [a.side >= WANTED, b.side >= WANTED];
  if (bigA !== bigB) return bigA ? -1 : 1;
  return bigA ? a.side - b.side : b.side - a.side;
};

export const iconLinks = (html: string, page: URL): URL[] =>
  html
    .split(/<link\b/i)
    .slice(1)
    .flatMap((rest) => iconIn(rest.slice(0, MAX_TAG).split(">", 1)[0] ?? "", page))
    .sort(byFit)
    .map(({ url }) => url);
