import { defineCollection } from "astro:content";
import { docsSchema } from "@astrojs/starlight/schema";
import { z } from "astro/zod";
import { docs } from "./loader.ts";

export const collections = {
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
