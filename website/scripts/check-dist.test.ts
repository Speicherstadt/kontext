import { expect, test } from "bun:test";
import { brokenLinks, FOREIGN, parsePage } from "./check-dist.ts";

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

test("erkennt fremde Schriften, auch als @import", () => {
  expect(FOREIGN.test('@import "https://fonts.googleapis.com/css2?family=Inter";')).toBe(true);
  expect(FOREIGN.test("src:url(https://fonts.gstatic.com/a.woff2)")).toBe(true);
  expect(FOREIGN.test('<a href="https://github.com/x">')).toBe(false);
});
