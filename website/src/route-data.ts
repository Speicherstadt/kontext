import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { DESCRIPTION, REPO, SITE } from "./site.ts";

type Route = Parameters<Parameters<typeof defineRouteMiddleware>[0]>[0]["locals"]["starlightRoute"];
type Head = Route["head"];

const meta = (key: "name" | "property", name: string, content: string): Head[number] => ({
  tag: "meta",
  attrs: { [key]: name, content },
});

const structuredData = (image: string) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Kontext",
  url: `${SITE}/`,
  description: DESCRIPTION,
  inLanguage: "en",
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
  (tag === "link" && (attrs?.rel === "canonical" || attrs?.rel === "sitemap")) ||
  (tag === "meta" &&
    ["og:title", "og:type", "og:url", "og:locale", "og:image"].includes(String(attrs?.property)));

type Entry = Route["sidebar"][number];

const flatten = (entries: Entry[]): Extract<Entry, { type: "link" }>[] =>
  entries.flatMap((entry) => (entry.type === "link" ? [entry] : flatten(entry.entries)));

/** Suchmaschinen und Link-Vorschauen (WhatsApp, Signal, Mail, LinkedIn). */
export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  const data = route.entry.data as typeof route.entry.data & { og_title?: string; image?: string };
  const isHome = route.id === "";
  const is404 = route.id === "404";
  const url = isHome ? `${SITE}/` : `${SITE}/${route.id}.html`;
  const image = `${SITE}/${data.image ?? "screenshots/mail.png"}`;
  const added: Head = [
    meta("property", "og:type", isHome ? "website" : "article"),
    meta("property", "og:locale", "en_US"),
    meta("property", "og:title", data.og_title ?? data.title),
    meta("property", "og:image", image),
    { tag: "link", attrs: { rel: "sitemap", href: "/sitemap.xml" } },
    ...(is404
      ? [meta("name", "robots", "noindex")]
      : [
          { tag: "link", attrs: { rel: "canonical", href: url } } as const,
          meta("property", "og:url", url),
        ]),
    ...(isHome
      ? [
          {
            tag: "script",
            attrs: { type: "application/ld+json" },
            content: JSON.stringify(structuredData(image)),
          } as const,
        ]
      : []),
  ];
  // Die Startseite heißt überall „/“, nicht index.html
  const home = (href: string) => (href === "/index.html" ? "/" : href);
  route.siteTitleHref = home(route.siteTitleHref);
  [...flatten(route.sidebar), route.pagination.prev, route.pagination.next].forEach((link) => {
    if (link) link.href = home(link.href);
  });
  route.head = [...route.head.filter((entry) => !isReplaced(entry)), ...added];
});
