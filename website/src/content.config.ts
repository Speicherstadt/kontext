import { defineCollection } from "astro:content";
import { i18nLoader } from "@astrojs/starlight/loaders";
import { i18nSchema } from "@astrojs/starlight/schema";
import { docsLoader, pageSchema } from "@speicherstadt/docs/content";
import { titles } from "./nav.ts";

export const collections = {
  // Starlights deutsche Texte duzen, die App und die Website siezen (content/i18n/de.json)
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
  docs: defineCollection({
    // entdecken.md ist nur die Weiterleitung der alten Adresse (pages/entdecken.html.ts)
    loader: docsLoader({ titles, pattern: ["*.md", "de/*.md", "!entdecken.md"] }),
    schema: pageSchema,
  }),
};
