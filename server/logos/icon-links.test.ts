// @vitest-environment node
import { expect, it } from "vitest";
import { iconLinks } from "./icon-links";

const page = new URL("https://www.firma.de/start/");
const links = (html: string) => iconLinks(html, page).map((url) => url.href);

it("nimmt das kleinste Icon, das groß genug ist, dann die kleineren", () => {
  expect(
    links(`<head><LINK REL="shortcut icon" href='/favicon.ico'>
      <link rel="icon" sizes="16x16" href="/16.png"><link href=/512.png sizes=512x512 rel=icon>
      <link rel="apple-touch-icon" href="../touch.png?a=1&amp;b=2">
      <link rel="stylesheet" href="/stil.css"><link rel="mask-icon" href="/maske.png">`),
  ).toEqual([
    "https://www.firma.de/touch.png?a=1&b=2",
    "https://www.firma.de/512.png",
    "https://www.firma.de/favicon.ico",
    "https://www.firma.de/16.png",
  ]);
});

it("zieht das Touch-Icon vor: Es ist deckend, ein großes Favicon oft durchsichtig", () => {
  expect(
    links(
      `<link rel="icon" sizes="96x96" href="/96.png"><link rel="apple-touch-icon" href="/touch.png">`,
    ),
  ).toEqual(["https://www.firma.de/touch.png", "https://www.firma.de/96.png"]);
});

it("lässt SVG, data:, http und Links ohne Ziel weg", () => {
  expect(
    links(`<link rel="icon" href="/logo.svg"><link rel="icon" type="image/svg+xml" href="/logo">
      <link rel="icon" href="data:image/png;base64,AAAA"><link rel="icon" href="http://firma.de/a.png">
      <link rel="icon"><link rel="icon" href="https://cdn.example/a.png">`),
  ).toEqual(["https://cdn.example/a.png"]);
});

it("ist mit einer böswilligen Seite schnell fertig", () => {
  const started = performance.now();
  for (const piece of ["<link ", "<link a", "a", '<link rel="', "= ", "a-"]) {
    links(`<link ${piece.repeat(500_000 / piece.length)}`);
  }
  expect(performance.now() - started).toBeLessThan(2000);
});
