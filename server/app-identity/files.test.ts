// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createOwnFiles, manifestFor, pageFor } from "./files";

/** Die Vorlage der App selbst: Ändert sich ihr Kopf, fällt hier auf, dass der Name nicht mehr hineinkommt. */
const PAGE = readFileSync("index.html", "utf8");
const MANIFEST = JSON.stringify({
  id: "/",
  name: "Kontext",
  short_name: "Kontext",
  start_url: "/",
  icons: [
    { src: "/icon-192.png", sizes: "192x192" },
    { src: "/icon-maskable-512.png", sizes: "512x512", purpose: "maskable" },
  ],
});

const headOf = (html: string) => {
  const page = new Map(
    [...html.matchAll(/<(?:meta name|link rel)="([^"]+)" (?:content|href)="([^"]*)"/g)].map(
      ([, key, value]) => [key, value],
    ),
  );
  return { title: html.match(/<title>(.*)<\/title>/)?.[1], of: (key: string) => page.get(key) };
};

it("setzt Name und Symbol in den Kopf der Seite und lässt den Rest", () => {
  const html = pageFor(PAGE, { name: "Kontext Weber", color: "blue" });
  const head = headOf(html);
  expect(head.title).toBe("Kontext Weber");
  expect(head.of("application-name")).toBe("Kontext Weber");
  expect(head.of("apple-mobile-web-app-title")).toBe("Kontext Weber");
  expect(head.of("icon")).toBe("/icons/blue/favicon.svg");
  expect(head.of("apple-touch-icon")).toBe("/icons/blue/apple-touch-icon.png");
  expect(head.of("apple-mobile-web-app-capable")).toBe("yes");
  expect(html).toContain('<script type="module" src="/src/main.tsx"></script>');
});

it("lässt in der Farbe von Kontext die Symbole, wo sie sind", () => {
  const head = headOf(pageFor(PAGE, { name: "Büro", color: "gray" }));
  expect(head.of("icon")).toBe("/favicon.svg");
  expect(head.title).toBe("Büro");
});

it("macht aus einem Namen nie etwas anderes als Text", () => {
  const html = pageFor(PAGE, { name: `"><script>x</script> $& A&B`, color: "red" });
  expect(html).not.toContain("<script>x");
  expect(headOf(html).title).toBe("&quot;&gt;&lt;script&gt;x&lt;/script&gt; $&amp; A&amp;B");
});

it("nennt im Manifest Name und Symbole, und behält die Kennung der installierten App", () => {
  expect(JSON.parse(manifestFor(MANIFEST, { name: 'Bau "Nord"', color: "pink" }))).toEqual({
    id: "/",
    name: 'Bau "Nord"',
    short_name: 'Bau "Nord"',
    start_url: "/",
    icons: [
      { src: "/icons/pink/icon-192.png", sizes: "192x192" },
      { src: "/icons/pink/icon-maskable-512.png", sizes: "512x512", purpose: "maskable" },
    ],
  });
});

it("antwortet nicht, wo die gebaute Datei stimmt oder fehlt", async () => {
  const files = (name: string, built: string | null = MANIFEST) =>
    createOwnFiles(
      async () => ({ name, color: "gray" }),
      async () => built,
    );
  expect(await files("Kontext")("/")).toBeNull();
  expect(await files("Büro")("/service-worker.js")).toBeNull();
  expect(await files("Büro", null)("/")).toBeNull();
  const manifest = await files("Büro")("/manifest.webmanifest");
  expect(manifest?.headers.get("content-type")).toBe("application/manifest+json");
});
