// https://kontext.email/ aus docs/ (Astro Starlight); .github/workflows/docs.yml veröffentlicht.
import { rename } from "node:fs/promises";
import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { version } from "../package.json";
import { footer } from "./src/footer.ts";
import { icons, sidebar } from "./src/nav.ts";
import { rehypeHeadingSlugs } from "./src/plugins/rehype.ts";
import { remarkPythonMarkdown } from "./src/plugins/remark.ts";
import { DESCRIPTION, REPO, SITE } from "./src/site.ts";
import { rehypeCards } from "./theme/cards.ts";
import { docsTheme } from "./theme/index.ts";

export default defineConfig({
  site: SITE,
  // mail.html statt mail/: die Adressen von bisher, und die relativen Bildpfade stimmen auf GitHub
  build: { format: "file" },
  markdown: {
    // Python-Markdown setzt keine typografischen Zeichen, also auch hier keine
    processor: unified({
      smartypants: false,
      remarkPlugins: [remarkPythonMarkdown],
      rehypePlugins: [rehypeHeadingSlugs, [rehypeCards, icons]],
    }),
  },
  integrations: [
    // Die Startseite unter /de/ braucht eine index.html, „file“ schreibt de.html. Vor starlight(),
    // damit dessen Suche die neue Adresse kennt
    {
      name: "kontext-de-index",
      hooks: {
        "astro:build:done": ({ dir }) =>
          rename(new URL("de.html", dir), new URL("de/index.html", dir)),
      },
    },
    starlight({
      title: "Kontext",
      description: DESCRIPTION,
      // Englisch ohne Präfix, Deutsch unter /de/ (src/i18n.ts)
      defaultLocale: "root",
      locales: { root: { label: "English", lang: "en" }, de: { label: "Deutsch", lang: "de" } },
      markdown: { processedDirs: ["../docs"] },
      logo: { src: "../docs/assets/icon.svg" },
      favicon: "/assets/icon.svg",
      titleDelimiter: "-",
      social: [
        { icon: "github", label: "Source code on GitHub", href: REPO },
        {
          icon: "seti:docker",
          label: "Images on Docker Hub",
          href: "https://hub.docker.com/r/tristanteu/kontext",
        },
      ],
      editLink: { baseUrl: `${REPO}/edit/main/website/` },
      lastUpdated: true,
      sidebar: sidebar(),
      routeMiddleware: "./src/route-data.ts",
      components: {
        PageTitle: "./src/components/PageTitle.astro",
        MarkdownContent: "./src/components/MarkdownContent.astro",
        LanguageSelect: "./src/components/LanguageSelect.astro",
      },
      plugins: [
        // Blau wie der Akzent der App (src/styles.css)
        docsTheme({ accent: { light: "#1d58d4", dark: "#7aa8ff" }, version, footer }),
      ],
    }),
    // Steht an der Stelle von @astrojs/sitemap, das Starlight sonst selbst einbindet: Die Adresse
    // bleibt /sitemap.xml (pages/sitemap.xml.ts), auf die robots.txt zeigt
    { name: "@astrojs/sitemap", hooks: {} },
  ],
});
