import { getCollection } from "astro:content";
import type { APIRoute } from "astro";
import { address, alternates, splitRoute } from "../i18n.ts";
import { translatedPages } from "../translated.ts";

const link = ([lang, href]: readonly [string, string]) =>
  `<xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`;

/** Ohne die Ersatzseiten unter /de/: Die stehen nicht in docs/de/. */
export const GET: APIRoute = async () => {
  const translated = await translatedPages();
  const urls = (await getCollection("docs"))
    .map(({ id }) => splitRoute(id))
    .map(({ page, german }) => {
      const links = translated.has(page) ? alternates(page).map(link).join("") : "";
      return `  <url><loc>${address(page, german)}</loc>${links}</url>`;
    })
    .sort();
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`);
};
