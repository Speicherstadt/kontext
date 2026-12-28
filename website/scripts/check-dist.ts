/**
 * Prüft die gebaute Website (website/dist), was der Build selbst nicht merkt: kaputte interne
 * Links und Anker, die Angaben für Suchmaschinen, die Sprachen (lang, hreflang, Sitemap, Anker der
 * Übersetzungen), deutsche Bilder auf den deutschen Seiten, keine Anfragen an fremde Schriften oder CDNs.
 * `bun scripts/check-dist.ts [Ordner]`, in .github/workflows/docs.yml.
 */
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const SITE = "https://kontext.email";
/** Kommt erst im Workflow dazu (bun run build:demo) */
const DEMO = "/demo/";
export const FOREIGN =
  /(?:(?:src|href)=["']|url\(["']?|@import\s*["'])(?:https?:)?\/\/(?:fonts\.googleapis|fonts\.gstatic|unpkg|cdn\.jsdelivr)/;

export type Page = {
  path: string;
  ids: Set<string>;
  links: string[];
  html: string;
  lang: string;
  canonical: string;
  /** hreflang → Datei */
  alternates: Map<string, string>;
  /** Anker im Text der Seite, ohne die der Oberfläche */
  anchors: Set<string>;
};

/** Die Datei hinter einer Adresse der Website */
const fileOf = (url: URL) =>
  decodeURIComponent(url.pathname)
    .slice(1)
    .replace(/(?<=^|\/)$/, "index.html");

export const parsePage = (path: string, html: string): Page => {
  const ids = new Set<string>();
  const links: string[] = [];
  const found = { lang: "", canonical: "" };
  const alternates = new Map<string, string>();
  const anchors = new Set<string>();
  new HTMLRewriter()
    .on("html", {
      element(element) {
        found.lang = element.getAttribute("lang") ?? "";
      },
    })
    .on("link[rel=canonical]", {
      element(element) {
        found.canonical = fileOf(new URL(element.getAttribute("href") ?? "", SITE));
      },
    })
    .on("link[rel=alternate][hreflang]", {
      element(element) {
        const url = new URL(element.getAttribute("href") ?? "", SITE);
        alternates.set(element.getAttribute("hreflang") ?? "", fileOf(url));
      },
    })
    .on(".sl-markdown-content [id]", {
      element(element) {
        anchors.add(element.getAttribute("id") ?? "");
      },
    })
    // Das Vorschaubild ist kein Link, muss aber genauso als Datei da sein
    .on('meta[property="og:image"]', {
      element(element) {
        links.push(element.getAttribute("content") ?? "");
      },
    })
    .on("*", {
      element(element) {
        const id = element.getAttribute("id");
        if (id) ids.add(id);
        const url = element.getAttribute("href") ?? element.getAttribute("src");
        if (url) links.push(url.replaceAll("&amp;", "&"));
        const srcset = element.getAttribute("srcset")?.split(",") ?? [];
        links.push(...srcset.map((entry) => entry.trim().split(" ")[0] ?? ""));
      },
    })
    .transform(html);
  return { path, ids, links, html, ...found, alternates, anchors };
};

/** Pfad und Anker eines Links auf die eigene Website, sonst nichts. */
export const target = (from: string, link: string) => {
  const url = new URL(link, `${SITE}/${from}`);
  if (url.origin !== SITE || url.pathname.startsWith(DEMO)) return undefined;
  const path = fileOf(url);
  // #only-light/#only-dark an Bildern sind Schalter für das Thema, keine Anker
  const anchor = decodeURIComponent(url.hash.slice(1)).replace(/^only-(light|dark)$/, "");
  return { path, anchor };
};

export const brokenLinks = (pages: Map<string, Page>, files: Set<string>) =>
  [...pages.values()].flatMap((page) =>
    page.links.flatMap((link) => {
      const to = target(page.path, link);
      if (!to) return [];
      if (!files.has(to.path)) return [`${page.path}: ${link} (Datei fehlt)`];
      const ids = pages.get(to.path)?.ids;
      return to.anchor && !ids?.has(to.anchor) ? [`${page.path}: ${link} (Anker fehlt)`] : [];
    }),
  );

const isRedirect = ({ html }: Page) => html.includes('http-equiv="refresh"');

const sameMap = (a: Map<string, string>, b: Map<string, string>) =>
  a.size === b.size && [...a].every(([key, value]) => b.get(key) === value);

const only = (a: Set<string>, b: Set<string>) =>
  [...a].filter((id) => !b.has(id)).join(", ") || "–";

/** hreflang nur zwischen Übersetzungen, und dann auf beiden Seiten dasselbe */
const alternateProblems = (page: Page, pages: Map<string, Page>) => {
  if (!page.alternates.size) return [];
  const english = page.alternates.get("en") ?? "";
  const german = page.alternates.get("de") ?? "";
  const complete =
    page.alternates.size === 3 &&
    german === `de/${english}` &&
    page.alternates.get("x-default") === english &&
    [english, german].includes(page.path);
  if (!complete) return [`${page.path}: hreflang falsch`];
  const other = page.path === english ? german : english;
  const back = pages.get(other)?.alternates;
  return back && sameMap(back, page.alternates)
    ? []
    : [`${page.path}: hreflang nicht wechselseitig mit ${other}`];
};

/** Unsere Screenshots mit englischer Oberfläche; die deutschen liegen unter screenshots/de/ */
const ENGLISH_PICTURE = /(?<=["'](?:https:\/\/kontext\.email)?)\/screenshots\/(?!de\/)[^"'#]+/g;

const englishPictures = ({ path, html }: Page) =>
  [...new Set(html.match(ENGLISH_PICTURE))].map((url) => `${path}: englisches Bild ${url}`);

/** Eine deutsche Seite ist eine Übersetzung oder verweist mit canonical auf die englische. */
const germanProblems = (page: Page, pages: Map<string, Page>) => {
  const path = page.path.replace(/^de\//, "");
  if (page.canonical !== page.path) {
    return [
      ...(page.canonical === path ? [] : [`${page.path}: canonical falsch`]),
      ...(page.alternates.size ? [`${page.path}: hreflang auf einer nicht übersetzten Seite`] : []),
      ...(page.html.includes("data-pagefind-body")
        ? [`${page.path}: Ersatzseite steht im Suchindex`]
        : []),
    ];
  }
  const english = pages.get(path);
  if (!english) return [`${page.path}: englische Seite ${path} fehlt`];
  // Ändert sich die englische Seite, fällt hier auf, dass die Übersetzung noch die alte ist
  const stale =
    only(english.anchors, page.anchors) !== "–" || only(page.anchors, english.anchors) !== "–";
  return [
    ...englishPictures(page),
    ...(page.alternates.size ? [] : [`${page.path}: hreflang fehlt`]),
    ...(stale
      ? [
          `${page.path}: Anker anders als in ${path} (nur englisch: ${only(english.anchors, page.anchors)}; nur deutsch: ${only(page.anchors, english.anchors)})`,
        ]
      : []),
  ];
};

export const languageProblems = (pages: Map<string, Page>) =>
  [...pages.values()]
    .filter((page) => !isRedirect(page))
    .flatMap((page) => {
      const lang = page.path.startsWith("de/") ? "de" : "en";
      return [
        ...(page.lang === lang ? [] : [`${page.path}: lang="${page.lang}" statt "${lang}"`]),
        ...alternateProblems(page, pages),
        ...(lang === "de" ? germanProblems(page, pages) : []),
      ];
    });

/** In der Sitemap stehen genau die eigenständigen Seiten, mit dem hreflang der Seite. */
export const sitemapProblems = (xml: string, pages: Map<string, Page>) => {
  const entries = new Map(
    [...xml.matchAll(/<url>(.*?)<\/url>/gs)].map(([, entry = ""]) => {
      const file = (url: string) => fileOf(new URL(url, SITE));
      const links = [...entry.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)];
      return [
        file(entry.match(/<loc>(.*?)<\/loc>/)?.[1] ?? ""),
        new Map(links.map(([, lang = "", url = ""]) => [lang, file(url)])),
      ];
    }),
  );
  const own = new Set(
    [...pages.values()].filter((page) => page.canonical === page.path).map((page) => page.path),
  );
  return [
    ...[...entries].flatMap(([path, alternates]) => {
      if (!own.has(path)) return [`sitemap.xml: ${path} gehört nicht hinein`];
      const same = sameMap(alternates, pages.get(path)?.alternates ?? new Map());
      return same ? [] : [`sitemap.xml: ${path} mit anderem hreflang als die Seite`];
    }),
    ...[...own].filter((path) => !entries.has(path)).map((path) => `sitemap.xml: ${path} fehlt`),
  ];
};

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

/** Was für jede Seite gilt; Weiterleitungen haben nur Titel und noindex. */
const pageProblems = (page: Page) => {
  const { path, html } = page;
  const redirect = isRedirect(page);
  const hidden = redirect || path === "404.html";
  const rules: [boolean, string][] = [
    // Ein <title> als Platzhalter im Text verschluckt den Rest der Seite: &lt;title> schreiben
    [count(html, /<title>/g) === 1, "nicht genau ein <title>"],
    [hidden === /name="robots" content="noindex"/.test(html), "noindex falsch"],
    [redirect || html.includes('property="og:image"'), "og:image fehlt"],
    [redirect || html.includes("teufel-it.de/de/impressum/"), "Legal notice fehlt"],
    [redirect || html.includes("speicherstadt.org/datenschutz/"), "Privacy fehlt"],
    // Das Bild oben ist das Größte beim Öffnen; welche Fassung zu sehen ist, entscheidet erst CSS
    [
      !/<img(?=[^>]*showcase-cover)(?=[^>]*loading="lazy")/.test(html),
      "Bild oben lädt erst verzögert",
    ],
    // Ohne Git-Historie fehlte das Datum, ohne dass der Build scheitert
    [
      hidden || /(Last updated|Zuletzt aktualisiert):.{0,40}<time datetime=/s.test(html),
      "Datum fehlt",
    ],
  ];
  return rules.filter(([ok]) => !ok).map(([, problem]) => `${path}: ${problem}`);
};

/** Was für bestimmte Dateien gilt: [Datei, Text, der darin stehen muss] */
const REQUIRED: [string, string][] = [
  ["index.html", `<link rel="canonical" href="${SITE}/"`],
  ["index.html", "application/ld+json"],
  ["index.html", `"installUrl":"${SITE}/installation.html"`],
  ["en/mail.html", "/mail.html"],
  ["de/index.html", `<link rel="canonical" href="${SITE}/de/"`],
  ["de/index.html", "application/ld+json"],
  ["de/ueberblick.html", `hreflang="en" href="${SITE}/ueberblick.html"`],
  ["de/hosted.html", `hreflang="en" href="${SITE}/hosted.html"`],
  ["entdecken.html", `url=/"`],
  ["sitemap.xml", `<loc>${SITE}/</loc>`],
  ["robots.txt", `Sitemap: ${SITE}/sitemap.xml`],
];

export const check = async (dist: string) => {
  const files = new Set(
    await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: dist, onlyFiles: true })),
  );
  const read = (path: string) => readFile(join(dist, path), "utf-8");
  const html = [...files].filter((path) => path.endsWith(".html") && !path.startsWith("demo/"));
  const pages = new Map(
    await Promise.all(html.map(async (path) => [path, parsePage(path, await read(path))] as const)),
  );
  const styles = [...files].filter((path) => path.endsWith(".css"));
  const sources = [
    ...[...pages.values()].map((page) => [page.path, page.html] as const),
    ...(await Promise.all(styles.map(async (path) => [path, await read(path)] as const))),
  ];
  const missing = await Promise.all(
    REQUIRED.map(async ([path, text]) =>
      files.has(path) && (await read(path)).includes(text) ? [] : [`${path}: „${text}“ fehlt`],
    ),
  );
  return [
    ...(pages.size ? [] : [`${dist}: keine Seiten`]),
    ...missing.flat(),
    ...[...pages.values()].flatMap(pageProblems),
    ...brokenLinks(pages, files),
    ...languageProblems(pages),
    ...(files.has("sitemap.xml") ? sitemapProblems(await read("sitemap.xml"), pages) : []),
    ...sources.filter(([, text]) => FOREIGN.test(text)).map(([path]) => `${path}: fremde Quelle`),
  ];
};

if (import.meta.main) {
  const dist = resolve(process.argv[2] ?? join(import.meta.dirname, "../dist"));
  const problems = await check(dist);
  problems.forEach((problem) => {
    console.error(problem);
  });
  console.log(`${problems.length} Fehler in ${dist}`);
  process.exit(problems.length ? 1 : 0);
}
