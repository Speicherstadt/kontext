import type { Footer } from "../theme/index.ts";
import { pagePath } from "./i18n.ts";
import { REPO } from "./site.ts";

const page = (slug: string) => ({ en: pagePath(slug, false), de: pagePath(slug, true) });

export const footer: Footer = {
  claim: {
    en: "Mail, calendar, chat and telephone for small businesses. On your own server.",
    de: "Mail, Kalender, Chat und Telefon für kleine Firmen. Auf dem eigenen Server.",
  },
  columns: [
    {
      title: { en: "Product", de: "Produkt" },
      links: [
        {
          label: { en: "Try the demo", de: "Demo ausprobieren" },
          href: "https://kontext.email/demo/",
        },
        { label: { en: "All features", de: "Alle Funktionen" }, href: page("ueberblick") },
        { label: { en: "What's new", de: "Was ist neu" }, href: `${REPO}/blob/main/CHANGELOG.md` },
        { label: "Roadmap", href: `${REPO}/blob/main/ROADMAP.md` },
      ],
    },
    {
      title: { en: "Run it", de: "Betreiben" },
      links: [
        {
          label: { en: "Hosted or with a partner", de: "Gehostet oder mit Partner" },
          href: page("hosted"),
        },
        { label: "Installation", href: page("installation") },
        { label: "Updates", href: page("installation-updates") },
        {
          label: { en: "Become a partner", de: "Partner werden" },
          href: "https://speicherstadt.org/partner/",
        },
      ],
    },
    {
      title: { en: "Join in", de: "Mitmachen" },
      links: [
        {
          label: { en: "Report a bug", de: "Fehler melden" },
          href: `${REPO}/issues/new?template=bug_report.yml`,
        },
        {
          label: { en: "Suggest an idea", de: "Idee vorschlagen" },
          href: `${REPO}/issues/new?template=feature_request.yml`,
        },
        { label: { en: "Contribute", de: "Mitwirken" }, href: page("mitwirken") },
        {
          label: { en: "More open-source apps", de: "Weitere Open-Source-Apps" },
          href: "https://speicherstadt.org/",
        },
      ],
    },
  ],
  legal: {
    text: {
      en: "© Tristan Teufel and contributors",
      de: "© Tristan Teufel und Mitwirkende",
    },
    links: [
      {
        label: { en: "License AGPL-3.0", de: "Lizenz AGPL-3.0" },
        href: `${REPO}/blob/main/LICENSE`,
      },
      {
        label: { en: "Legal notice", de: "Impressum" },
        href: "https://teufel-it.de/de/impressum/",
      },
      {
        label: { en: "Privacy", de: "Datenschutz" },
        href: "https://speicherstadt.org/datenschutz/",
      },
    ],
    note: {
      en: "Not affiliated with Stalwart Labs, Google, Microsoft or the makers of the other products named here; the names are trademarks of their owners.",
      de: "Keine Verbindung zu Stalwart Labs, Google, Microsoft oder den Herstellern der anderen genannten Produkte; die Namen sind Marken ihrer Inhaber.",
    },
  },
};
