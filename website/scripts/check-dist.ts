/**
 * Prüft die gebaute Website (website/dist), was der Build selbst nicht merkt: kaputte interne
 * Links und Anker, die Angaben für Suchmaschinen, keine Anfragen an fremde Schriften oder CDNs.
 * `bun scripts/check-dist.ts [Ordner]`, in .github/workflows/docs.yml.
 */
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const SITE = "https://kontext.email";
/** Kommt erst im Workflow dazu (bun run build:demo) */
const DEMO = "/demo/";
export const FOREIGN =
  /(?:(?:src|href)=["']|url\(["']?|@import\s*["'])(?:https?:)?\/\/(?:fonts\.googleapis|fonts\.gstatic|unpkg|cdn\.jsdelivr)/;

export type Page = { path: string; ids: Set<string>; links: string[]; html: string };

export const parsePage = (path: string, html: string): Page => {
  const ids = new Set<string>();
  const links: string[] = [];
  new HTMLRewriter()
    .on("*", {
      element(element) {
        const id = element.getAttribute("id");
        if (id) ids.add(id);
        const url = element.getAttribute("href") ?? element.getAttribute("src");
        if (url) links.push(url.replaceAll("&amp;", "&"));
      },
    })
    .transform(html);
  return { path, ids, links, html };
};

/** Pfad und Anker eines Links auf die eigene Website, sonst nichts. */
export const target = (from: string, link: string) => {
  const url = new URL(link, `${SITE}/${from}`);
  if (url.origin !== SITE || url.pathname.startsWith(DEMO)) return undefined;
  const path = decodeURIComponent(url.pathname).slice(1) || "index.html";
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

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

/** Was für jede Seite gilt; Weiterleitungen haben nur Titel und noindex. */
const pageProblems = ({ path, html }: Page) => {
  const redirect = html.includes('http-equiv="refresh"');
  const hidden = redirect || path === "404.html";
  const rules: [boolean, string][] = [
    // Ein <title> als Platzhalter im Text verschluckt den Rest der Seite: &lt;title> schreiben
    [count(html, /<title>/g) === 1, "nicht genau ein <title>"],
    [hidden === /name="robots" content="noindex"/.test(html), "noindex falsch"],
    [redirect || html.includes('property="og:image"'), "og:image fehlt"],
    [redirect || html.includes("teufel-it.de/de/impressum/"), "Legal notice fehlt"],
    [redirect || html.includes("speicherstadt.org/datenschutz/"), "Privacy fehlt"],
    // Ohne Git-Historie fehlte das Datum, ohne dass der Build scheitert
    [hidden || /Last updated:.{0,40}<time datetime=/s.test(html), "Datum fehlt"],
  ];
  return rules.filter(([ok]) => !ok).map(([, problem]) => `${path}: ${problem}`);
};

/** Was für bestimmte Dateien gilt: [Datei, Text, der darin stehen muss] */
const REQUIRED: [string, string][] = [
  ["index.html", `<link rel="canonical" href="${SITE}/"`],
  ["index.html", "application/ld+json"],
  ["index.html", `"installUrl":"${SITE}/installation.html"`],
  ["en/mail.html", "/mail.html"],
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
