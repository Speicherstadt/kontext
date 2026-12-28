import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { address, alternates, pagePath, splitRoute } from "./i18n.ts";
import { DESCRIPTION, DESCRIPTION_DE, REPO, SITE } from "./site.ts";
import { translatedPages } from "./translated.ts";

type Route = Parameters<Parameters<typeof defineRouteMiddleware>[0]>[0]["locals"]["starlightRoute"];
type Head = Route["head"];

const meta = (key: "name" | "property", name: string, content: string): Head[number] => ({
  tag: "meta",
  attrs: { [key]: name, content },
});

const structuredData = (german: boolean, image: string) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Kontext",
  url: address("index", german),
  description: german ? DESCRIPTION_DE : DESCRIPTION,
  inLanguage: german ? "de" : "en",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Linux, Docker",
  isAccessibleForFree: true,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  image,
  installUrl: `${SITE}/installation.html`,
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
  sameAs: [REPO],
});

/** Ersetzt, was Starlight anders schreibt: Startseite als „/“, Titel und Bild der Link-Vorschau. */
const isReplaced = ({ tag, attrs }: Head[number]) =>
  (tag === "link" && ["canonical", "sitemap", "alternate"].includes(String(attrs?.rel))) ||
  (tag === "meta" &&
    ["og:title", "og:type", "og:url", "og:locale", "og:image"].includes(String(attrs?.property)));

type Entry = Route["sidebar"][number];

const flatten = (entries: Entry[]): Extract<Entry, { type: "link" }>[] =>
  entries.flatMap((entry) => (entry.type === "link" ? [entry] : flatten(entry.entries)));

const hreflang = ([lang, href]: readonly [string, string]) =>
  ({ tag: "link", attrs: { rel: "alternate", hreflang: lang, href } }) as const;

/** Die Startseiten heißen überall „/“ und „/de/“, nicht index.html oder de.html. */
const home = (href: string) =>
  ({ "/index.html": pagePath("index", false), "/de.html": pagePath("index", true) })[href] ?? href;

/** Suchmaschinen und Link-Vorschauen (WhatsApp, Signal, Mail, LinkedIn). */
export const onRequest = defineRouteMiddleware(async (context) => {
  const route = context.locals.starlightRoute;
  const data = route.entry.data as typeof route.entry.data & { og_title?: string; image?: string };
  const { page, german } = splitRoute(route.id);
  const is404 = route.id === "404";
  const isHome = !is404 && page === "index" && !route.isFallback;
  const translated = !is404 && (await translatedPages()).has(page);
  // Eine Ersatzseite ist die englische noch einmal: canonical dorthin, nicht in die Suche
  const url = address(page, german && !route.isFallback);
  const fallbackImage =
    german && !route.isFallback ? "screenshots/de/mail.png" : "screenshots/mail.png";
  const image = `${SITE}/${data.image ?? fallbackImage}`;
  const added: Head = [
    meta("property", "og:type", isHome ? "website" : "article"),
    meta("property", "og:locale", german ? "de_DE" : "en_US"),
    meta("property", "og:title", data.og_title ?? data.title),
    meta("property", "og:image", image),
    { tag: "link", attrs: { rel: "sitemap", href: "/sitemap.xml" } },
    ...(is404
      ? [meta("name", "robots", "noindex")]
      : [
          { tag: "link", attrs: { rel: "canonical", href: url } } as const,
          meta("property", "og:url", url),
        ]),
    ...(translated ? alternates(page).map(hreflang) : []),
    ...(isHome
      ? [
          {
            tag: "script",
            attrs: { type: "application/ld+json" },
            content: JSON.stringify(structuredData(german, image)),
          } as const,
        ]
      : []),
  ];
  if (route.isFallback) {
    // Eine Kopie: den Eintrag teilt sich die Ersatzseite mit der englischen
    route.entry = { ...route.entry, data: { ...route.entry.data, pagefind: false } };
  }
  route.siteTitleHref = home(route.siteTitleHref);
  [...flatten(route.sidebar), route.pagination.prev, route.pagination.next].forEach((link) => {
    if (link) link.href = home(link.href);
  });
  route.head = [...route.head.filter((entry) => !isReplaced(entry)), ...added];
});
