/**
 * Englisch liegt ohne Präfix, Deutsch unter /de/. Übersetzt sind die Seiten aus docs/de/; für alle
 * anderen baut Starlight unter /de/ eine Ersatzseite mit dem englischen Text und deutscher Oberfläche.
 */
import { SITE } from "./site.ts";

export type Route = { page: string; german: boolean };

/** `route.id` von Starlight ("" und "de" sind die Startseiten) oder die id eines Eintrags aus docs/ */
export const splitRoute = (id: string): Route => {
  const german = id === "de" || id.startsWith("de/");
  return { page: (german ? id.slice(3) : id) || "index", german };
};

export const pagePath = (page: string, german: boolean) =>
  `${german ? "/de/" : "/"}${page === "index" ? "" : `${page}.html`}`;

export const address = (page: string, german: boolean) => `${SITE}${pagePath(page, german)}`;

/** Die Sprachfassungen einer übersetzten Seite, für hreflang in Kopf und Sitemap */
export const alternates = (page: string) =>
  [
    ["en", address(page, false)],
    ["de", address(page, true)],
    ["x-default", address(page, false)],
  ] as const;
