import { expect, test } from "bun:test";
import { address, pagePath, splitRoute } from "./i18n.ts";

test("Route von Starlight → Seite und Sprache", () => {
  expect(splitRoute("")).toEqual({ page: "index", german: false });
  expect(splitRoute("index")).toEqual({ page: "index", german: false });
  expect(splitRoute("de")).toEqual({ page: "index", german: true });
  expect(splitRoute("de/hosted")).toEqual({ page: "hosted", german: true });
  expect(splitRoute("demo-build")).toEqual({ page: "demo-build", german: false });
});

test("Adressen: die Startseiten sind Verzeichnisse, der Rest .html", () => {
  expect(pagePath("index", false)).toBe("/");
  expect(pagePath("index", true)).toBe("/de/");
  expect(pagePath("mail", false)).toBe("/mail.html");
  expect(address("hosted", true)).toBe("https://kontext.email/de/hosted.html");
});
