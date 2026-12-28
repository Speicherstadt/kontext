import { expect, test } from "bun:test";
import {
  brokenLinks,
  FOREIGN,
  languageProblems,
  parsePage,
  sitemapProblems,
} from "./check-dist.ts";

const SITE = "https://kontext.email";
const address = (path: string) => `${SITE}/${path.replace(/index\.html$/, "")}`;
const alternates = (en: string, de: string) =>
  [
    ["en", en],
    ["de", de],
    ["x-default", en],
  ]
    .map(
      ([lang, path]) => `<link rel="alternate" hreflang="${lang}" href="${address(path ?? "")}">`,
    )
    .join("");
const built = (path: string, { lang = "en", canonical = path, head = "", ids = ["a"] } = {}) =>
  parsePage(
    path,
    `<html lang="${lang}"><head><link rel="canonical" href="${address(canonical)}">${head}</head>
     <body><div id="chrome-${lang}"></div><div class="sl-markdown-content">${ids
       .map((id) => `<h2 id="${id}">x</h2>`)
       .join("")}</div></body></html>`,
  );
const pair = alternates("a.html", "de/a.html");
const byPath = (...pages: ReturnType<typeof parsePage>[]) =>
  new Map(pages.map((page) => [page.path, page]));
const english = built("a.html", { head: pair });
const german = built("de/a.html", { lang: "de", head: pair });

test("meldet fehlende Dateien und Anker, nicht Fremdes und die Demo", () => {
  const page = parsePage(
    "en/a.html",
    `<h2 id="da"></h2>
     <a href="#da"></a><a href="../b.html#weg"></a><a href="/c.html"></a>
     <a href="https://kontext.email/demo/"></a><a href="https://example.org/x"></a>
     <img src="/i.png#only-dark">`,
  );
  const files = new Set(["en/a.html", "b.html", "i.png"]);
  const pages = new Map([
    [page.path, page],
    ["b.html", parsePage("b.html", "")],
  ]);
  expect(brokenLinks(pages, files)).toEqual([
    "en/a.html: ../b.html#weg (Anker fehlt)",
    "en/a.html: /c.html (Datei fehlt)",
  ]);
});

test("das Vorschaubild (og:image) muss als Datei vorhanden sein", () => {
  const page = parsePage(
    "de/a.html",
    `<meta property="og:image" content="${SITE}/screenshots/de/mail.png">`,
  );
  expect(brokenLinks(byPath(page), new Set(["de/a.html"]))).toEqual([
    `de/a.html: ${SITE}/screenshots/de/mail.png (Datei fehlt)`,
  ]);
});

test("erkennt fremde Schriften, auch als @import", () => {
  expect(FOREIGN.test('@import "https://fonts.googleapis.com/css2?family=Inter";')).toBe(true);
  expect(FOREIGN.test("src:url(https://fonts.gstatic.com/a.woff2)")).toBe(true);
  expect(FOREIGN.test('<a href="https://github.com/x">')).toBe(false);
});

test("Verzeichnisadressen meinen die index.html darin", () => {
  const home = parsePage("de/index.html", "");
  const page = parsePage("a.html", '<a href="/de/"></a><a href="/"></a><a href="/fr/"></a>');
  expect(brokenLinks(byPath(page, home), new Set(["de/index.html", "index.html"]))).toEqual([
    "a.html: /fr/ (Datei fehlt)",
  ]);
});

test("ein übersetztes Paar und eine Ersatzseite ohne hreflang sind in Ordnung", () => {
  const fallback = built("de/b.html", { lang: "de", canonical: "b.html" });
  expect(languageProblems(byPath(english, german, built("b.html"), fallback))).toEqual([]);
});

test("lang passt zum Pfad", () => {
  expect(languageProblems(byPath(built("b.html", { lang: "de" })))).toEqual([
    'b.html: lang="de" statt "en"',
  ]);
});

test("hreflang fehlt auf einer Seite des Paars", () => {
  expect(languageProblems(byPath(built("a.html"), german))).toEqual([
    "de/a.html: hreflang nicht wechselseitig mit a.html",
  ]);
  expect(languageProblems(byPath(english, built("de/a.html", { lang: "de" })))).toEqual([
    "a.html: hreflang nicht wechselseitig mit de/a.html",
    "de/a.html: hreflang fehlt",
  ]);
});

test("eine Ersatzseite hat kein hreflang", () => {
  const fallback = built("de/a.html", { lang: "de", canonical: "a.html", head: pair });
  expect(languageProblems(byPath(built("a.html"), fallback))).toEqual([
    "de/a.html: hreflang nicht wechselseitig mit a.html",
    "de/a.html: hreflang auf einer nicht übersetzten Seite",
  ]);
});

test("eine Ersatzseite steht nicht im Suchindex", () => {
  const fallback = built("de/b.html", { lang: "de", canonical: "b.html" });
  const html = fallback.html.replace("<body>", "<body data-pagefind-body>");
  const indexed = parsePage("de/b.html", html);
  expect(languageProblems(byPath(built("b.html"), indexed))).toEqual([
    "de/b.html: Ersatzseite steht im Suchindex",
  ]);
});

test("eine deutsche Seite braucht ihr englisches Gegenstück mit gleichen Ankern", () => {
  expect(languageProblems(byPath(german))).toEqual([
    "de/a.html: hreflang nicht wechselseitig mit a.html",
    "de/a.html: englische Seite a.html fehlt",
  ]);
  const stale = built("de/a.html", { lang: "de", head: pair, ids: ["alt"] });
  expect(languageProblems(byPath(english, stale))).toEqual([
    "de/a.html: Anker anders als in a.html (nur englisch: a; nur deutsch: alt)",
  ]);
});

test("die Sitemap nennt die eigenständigen Seiten mit ihrem hreflang", () => {
  const link = (lang: string, path: string) =>
    `<xhtml:link rel="alternate" hreflang="${lang}" href="${address(path)}"/>`;
  const links = link("en", "a.html") + link("de", "de/a.html") + link("x-default", "a.html");
  const url = (path: string, inner = "") => `<url><loc>${address(path)}</loc>${inner}</url>`;
  const fallback = built("de/b.html", { lang: "de", canonical: "b.html" });
  const pages = byPath(english, german, built("b.html"), fallback);
  const good = url("a.html", links) + url("de/a.html", links) + url("b.html");
  expect(sitemapProblems(good, pages)).toEqual([]);
  expect(sitemapProblems(url("a.html") + url("de/b.html") + url("b.html"), pages)).toEqual([
    "sitemap.xml: a.html mit anderem hreflang als die Seite",
    "sitemap.xml: de/b.html gehört nicht hinein",
    "sitemap.xml: de/a.html fehlt",
  ]);
});

test("eine deutsche Seite zeigt keine englischen Bilder", () => {
  const shows = (body: string) => {
    const html = german.html.replace("</body>", `${body}</body>`);
    return languageProblems(byPath(english, parsePage("de/a.html", html)));
  };
  expect(
    shows(
      `<img data-original="/screenshots/de/mail.png">
       <img src="https://schreibzeug.app/screenshots/comments-light.png">`,
    ),
  ).toEqual([]);
  expect(shows('<img data-original="/screenshots/mail.png">')).toEqual([
    "de/a.html: englisches Bild /screenshots/mail.png",
  ]);
  expect(shows(`<meta property="og:image" content="${SITE}/screenshots/mail.png">`)).toEqual([
    "de/a.html: englisches Bild /screenshots/mail.png",
  ]);
});
