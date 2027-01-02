import { readFileSync } from "node:fs";
import { beforeEach, expect, it } from "vitest";
import { showIdentity, shownIdentity } from "./shown";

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
