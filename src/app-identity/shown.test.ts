import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { showIdentity, showKeptIdentity, shownIdentity } from "./shown";

const PAGE = readFileSync("index.html", "utf8");

beforeEach(() => {
  document.head.innerHTML = PAGE.slice(PAGE.indexOf("<head>") + 6, PAGE.indexOf("</head>"));
});

it("liest aus der Seite, wie die Instanz heißt und aussieht", () => {
  expect(shownIdentity()).toEqual({ name: "Kontext", color: "gray" });
});

it("zieht Titel und Symbole einer älteren Seite nach, auch die für das iPhone", () => {
  showIdentity({ name: "Kontext Weber", color: "blue" });
  expect(document.title).toBe("Kontext Weber");
  const of = (selector: string) => document.querySelector(selector)?.outerHTML;
  expect(of('meta[name="apple-mobile-web-app-title"]')).toContain('"Kontext Weber"');
  expect(of('link[rel="icon"]')).toContain('"/icons/blue/favicon.svg"');
  expect(of('link[rel="apple-touch-icon"]')).toContain('"/icons/blue/apple-touch-icon.png"');
  expect(shownIdentity()).toEqual({ name: "Kontext Weber", color: "blue" });
  showIdentity({ name: "Kontext", color: "gray" });
  expect(of('link[rel="icon"]')).toContain('"/favicon.svg"');
});

describe("beim Start", () => {
  const WEBER = { name: "Kontext Weber", color: "blue" } as const;
  const old = { name: "Kontext", color: "gray" };
  const freshPage = () => {
    document.head.innerHTML = PAGE.slice(PAGE.indexOf("<head>") + 6, PAGE.indexOf("</head>"));
  };
  const fromWorker = (controller: object | null) =>
    Object.defineProperty(navigator, "serviceWorker", {
      value: { controller },
      configurable: true,
    });

  afterEach(() => {
    localStorage.clear();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("trägt eine Seite vom Service Worker gleich, was der Server zuletzt sagte", () => {
    fromWorker({});
    showIdentity(WEBER);
    freshPage();
    showKeptIdentity();
    expect(shownIdentity()).toEqual(WEBER);
  });

  it("bleibt eine Seite vom Server, wie sie ist: Sie ist neuer als das Gemerkte", () => {
    fromWorker(null);
    showIdentity(WEBER);
    freshPage();
    showKeptIdentity();
    expect(shownIdentity()).toEqual(old);
  });

  it.each([null, "kaputt", '{"name":"Weber","color":"chrom"}'])(
    "übergeht Unlesbares: %s",
    (raw) => {
      fromWorker({});
      if (raw) localStorage.setItem("kontext.appIdentity", raw);
      showKeptIdentity();
      expect(shownIdentity()).toEqual(old);
    },
  );
});
