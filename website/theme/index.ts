/**
 * Das gemeinsame Aussehen unserer Doku-Seiten als Starlight-Plugin. Ein Projekt gibt nur Akzentfarbe,
 * Repository und Version an; Name, Logo und Menü stehen in seiner Starlight-Konfiguration.
 * Nichts hier darf etwas aus ../src kennen: Der Ordner soll einmal ein eigenes Paket werden.
 */
import { fileURLToPath } from "node:url";
import type { StarlightPlugin } from "@astrojs/starlight/types";

type Options = {
  /** Farbe für Links, den aktiven Menüpunkt und Kanten; als Text auf Weiß und auf Schwarz lesbar (4,5:1) */
  accent: { light: string; dark: string };
  /** Steht im Kopf neben dem Repository */
  version?: string;
};

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Gibt den Bausteinen (components/) die Angaben des Projekts. */
const optionsModule = (options: Options) => ({
  name: "docs-theme-options",
  resolveId: (id: string) => (id === "virtual:docs-theme" ? `\0${id}` : undefined),
  load: (id: string) =>
    id === "\0virtual:docs-theme"
      ? `export const version = ${JSON.stringify(options.version)}`
      : undefined,
});

export const docsTheme = (options: Options): StarlightPlugin => ({
  name: "docs-theme",
  hooks: {
    "config:setup": ({ config, updateConfig, addIntegration }) => {
      const { accent } = options;
      addIntegration({
        name: "docs-theme-options",
        hooks: {
          "astro:config:setup": ({ updateConfig: updateAstro }) => {
            updateAstro({ vite: { plugins: [optionsModule(options)] } });
          },
        },
      });
      updateConfig({
        customCss: [
          "@fontsource-variable/geist",
          "@fontsource-variable/geist-mono",
          ...["tokens", "layout", "navigation", "content", "showcase"].map((name) =>
            file(`./styles/${name}.css`),
          ),
          ...(config.customCss ?? []),
        ],
        head: [
          ...(config.head ?? []),
          {
            tag: "style",
            content: `:root{--dt-accent:${accent.dark}}:root[data-theme="light"]{--dt-accent:${accent.light}}`,
          },
        ],
        components: {
          SocialIcons: file("./components/RepoLink.astro"),
          ...config.components,
        },
      });
    },
  },
});
