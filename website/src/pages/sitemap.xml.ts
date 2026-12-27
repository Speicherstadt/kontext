import { getCollection } from "astro:content";
import type { APIRoute } from "astro";
import { SITE } from "../site.ts";

export const GET: APIRoute = async () => {
  const pages = await getCollection("docs");
  const urls = pages
    .map(({ id }) => (id === "index" ? `${SITE}/` : `${SITE}/${id}.html`))
    .sort()
    .map((url) => `  <url><loc>${url}</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`);
};
