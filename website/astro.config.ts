// https://kontext.email/ aus docs/ (Astro Starlight); .github/workflows/docs.yml veröffentlicht.
import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { sidebar } from "./src/nav.ts";
import { rehypeHeadingSlugs } from "./src/plugins/rehype.ts";
import { remarkPythonMarkdown } from "./src/plugins/remark.ts";
import { DESCRIPTION, REPO, SITE } from "./src/site.ts";

export default defineConfig({
  site: SITE,
  // mail.html statt mail/: die Adressen von bisher, und die relativen Bildpfade stimmen auf GitHub
  build: { format: "file" },
  markdown: {
    // Python-Markdown setzt keine typografischen Zeichen, also auch hier keine
    processor: unified({
      smartypants: false,
      remarkPlugins: [remarkPythonMarkdown],
      rehypePlugins: [rehypeHeadingSlugs],
    }),
  },
  integrations: [
    starlight({
      title: "Kontext",
      description: DESCRIPTION,
      // Englisch ohne Präfix; Deutsch kommt später als `de` unter /de/ dazu
      defaultLocale: "root",
      locales: { root: { label: "English", lang: "en" } },
      markdown: { processedDirs: ["../docs"] },
      logo: { src: "../docs/assets/icon.svg" },
      favicon: "/assets/icon.svg",
      titleDelimiter: "-",
      social: [{ icon: "github", label: "Source code on GitHub", href: REPO }],
      editLink: { baseUrl: `${REPO}/edit/main/website/` },
      lastUpdated: true,
      sidebar: sidebar(),
      routeMiddleware: "./src/route-data.ts",
      components: {
        PageTitle: "./src/components/PageTitle.astro",
        Footer: "./src/components/Footer.astro",
        MarkdownContent: "./src/components/MarkdownContent.astro",
      },
      customCss: [
        "@fontsource-variable/geist",
        "@fontsource-variable/geist-mono",
        "./src/styles/theme.css",
        "./src/styles/start.css",
      ],
    }),
    // Steht an der Stelle von @astrojs/sitemap, das Starlight sonst selbst einbindet: Die Adresse
    // bleibt /sitemap.xml (pages/sitemap.xml.ts), auf die robots.txt zeigt
    { name: "@astrojs/sitemap", hooks: {} },
  ],
});
