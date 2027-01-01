import { createRoutes } from "@speicherstadt/docs";

export const SITE = "https://kontext.email";
export const REPO = "https://github.com/Speicherstadt/kontext";
export const DESCRIPTION =
  "Mail, calendar, contacts, tasks, team chat and telephony (CTI) on your own server – the self-hosted alternative to Google Workspace and Microsoft 365, with Stalwart as the mail server.";
const DESCRIPTION_DE =
  "Mail, Kalender, Kontakte, Aufgaben, Team-Chat und Telefonie (CTI) auf Ihrem eigenen Server – die selbst betriebene Alternative zu Google Workspace und Microsoft 365, mit Stalwart als Mailserver.";

export const LANGUAGES = { en: "English", de: "Deutsch" };
export const routes = createRoutes({ site: SITE, languages: Object.keys(LANGUAGES) });

const application = (lang: "en" | "de") => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Kontext",
  url: routes.address("index", lang),
  description: lang === "de" ? DESCRIPTION_DE : DESCRIPTION,
  inLanguage: lang,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Linux, Docker",
  isAccessibleForFree: true,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  installUrl: `${SITE}/installation.html`,
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
  sameAs: [REPO],
});

/** Was Suchmaschinen über das Programm wissen sollen (schema.org) */
export const structuredData = { en: application("en"), de: application("de") };
