// https://kontext.email/ aus docs/; das meiste kommt aus @speicherstadt/docs (Speicherstadt/bausteine).
// .github/workflows/docs.yml veröffentlicht.
import { docsConfig } from "@speicherstadt/docs";
import { defineConfig } from "astro/config";
import { version } from "../package.json";
import { footer } from "./src/footer.ts";
import { movedAnchors } from "./src/moved-anchors.ts";
import { icons, nav } from "./src/nav.ts";
import { DESCRIPTION, LANGUAGES, REPO, SITE, structuredData } from "./src/site.ts";

export default defineConfig(
  docsConfig({
    site: SITE,
    title: "Kontext",
    description: DESCRIPTION,
    languages: LANGUAGES,
    // Blau wie der Akzent der App (src/styles.css)
    accent: { light: "#1d58d4", dark: "#7aa8ff" },
    version,
    repo: REPO,
    nav,
    icons,
    footer,
    movedAnchors,
    previewImage: { en: "screenshots/mail.png", de: "screenshots/de/mail.png" },
    structuredData,
    starlight: {
      logo: { src: "../docs/assets/icon.svg" },
      favicon: "/assets/icon.svg",
      social: [
        { icon: "github", label: "Source code on GitHub", href: REPO },
        {
          icon: "seti:docker",
          label: "Images on Docker Hub",
          href: "https://hub.docker.com/r/tristanteu/kontext",
        },
      ],
    },
  }),
);
