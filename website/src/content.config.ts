import { defineCollection } from "astro:content";
import { i18nLoader } from "@astrojs/starlight/loaders";
import { docsSchema, i18nSchema } from "@astrojs/starlight/schema";
import { z } from "astro/zod";
import { docs } from "./loader.ts";

export const collections = {
  // Starlights deutsche Texte duzen, die App und die Website siezen (content/i18n/de.json)
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
  docs: defineCollection({
    loader: docs(),
    schema: docsSchema({
      extend: z.object({
        // Jede Seite hat ihre eigene Beschreibung für Suchmaschinen, sonst scheitert der Build
        description: z.string(),
        og_title: z.string().optional(),
        image: z.string().optional(),
      }),
    }),
  }),
};
