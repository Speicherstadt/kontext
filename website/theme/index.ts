/**
 * Das gemeinsame Aussehen unserer Doku-Seiten als Starlight-Plugin. Ein Projekt gibt nur Akzentfarbe,
 * Version und Fußleiste an; Name, Logo und Menü stehen in seiner Starlight-Konfiguration.
 * Nichts hier darf etwas aus ../src kennen: Der Ordner soll einmal ein eigenes Paket werden.
 */
import { fileURLToPath } from "node:url";
import type { StarlightPlugin } from "@astrojs/starlight/types";
import { type RepoStats, repoStats } from "./repo-stats.ts";

/** Ein Text für alle Sprachen oder einer je Sprache */
export type Text = string | ({ en: string } & Record<string, string>);

type Link = { label: Text; href: Text };

export type Footer = {
  /** Ein, zwei Sätze unter dem Logo */
  claim: Text;
  columns: { title: Text; links: Link[] }[];
  /** Die letzte Zeile: Rechte, Impressum, Datenschutz und ein Hinweis, etwa zu Marken */
  legal: { text: Text; links: Link[]; note?: Text };
};

type Options = {
  /** Farbe für Links, den aktiven Menüpunkt und Kanten; als Text auf Weiß und auf Schwarz lesbar (4,5:1) */
  accent: { light: string; dark: string };
  /** Steht im Kopf neben dem Repository */
  version?: string;
  footer?: Footer;
};

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Gibt den Bausteinen (components/) die Angaben des Projekts. */
const optionsModule = ({ version, footer }: Options, stats: RepoStats | undefined) => ({
  name: "docs-theme-options",
  resolveId: (id: string) => (id === "virtual:docs-theme" ? `\0${id}` : undefined),
  load: (id: string) =>
    id === "\0virtual:docs-theme"
      ? `export const version = ${JSON.stringify(version)}; export const footer = ${JSON.stringify(footer)}; export const stats = ${JSON.stringify(stats)};`
      : undefined,
});

export const docsTheme = (options: Options): StarlightPlugin => ({
  name: "docs-theme",
  hooks: {
    "config:setup": async ({ config, updateConfig, addIntegration }) => {
      const { accent } = options;
      const stats = await repoStats(config.social?.find(({ icon }) => icon === "github")?.href);
      addIntegration({
        name: "docs-theme-options",
        hooks: {
          "astro:config:setup": ({ updateConfig: updateAstro }) => {
            updateAstro({ vite: { plugins: [optionsModule(options, stats)] } });
          },
        },
      });
      updateConfig({
        customCss: [
          "@fontsource-variable/geist",
          "@fontsource-variable/geist-mono",
          ...[
            "tokens",
            "layout",
            "navigation",
            "menu",
            "content",
            "showcase",
            "footer",
            "gallery",
          ].map((name) => file(`./styles/${name}.css`)),
          ...(config.customCss ?? []),
        ],
        head: [
          ...(config.head ?? []),
          {
            tag: "style",
            content: `:root{--dt-accent:${accent.dark}}:root[data-theme="light"]{--dt-accent:${accent.light}}`,
          },
          // Hier statt in der CSS-Datei: Kommt die später an, bricht der Browser das Überblenden mit
          // einem Fehler in der Konsole ab
          {
            tag: "style",
            content:
              "@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}",
          },
        ],
        components: {
          SocialIcons: file("./components/RepoLink.astro"),
          PageFrame: file("./components/PageFrame.astro"),
          ThemeSelect: file("./components/ThemeSelect.astro"),
          MobileMenuFooter: file("./components/MobileMenuFooter.astro"),
          Footer: file("./components/Footer.astro"),
          ...config.components,
        },
      });
    },
  },
});
