/**
 * Die Bereiche der Einstellungen (`/settings`) und der Verwaltung (`/admin`), je einer pro
 * `?section=` (src/routes/_app/settings.tsx, admin.tsx).
 */

const ownSections = [
  "profile",
  "signature",
  "accounts",
  "vacation",
  "deputy",
  "rules",
  "snippets",
  "sync",
  "security",
  "access",
  "encryption",
  "masked-email",
  "agents",
  "appearance",
  "deleted",
  "about",
] as const;

export const companySections = [
  "employees",
  "mailboxes",
  "resources",
  "company-signature",
  "company-legal",
  "company-vacation",
  "company-chat",
  "company-security",
  "company-idle",
  "company-external",
  "company-smime",
  "company-backup",
  "company-audit",
  "company-health",
  "company-app",
  "company-branding",
  "company-sso",
  "phone",
  "migration",
] as const;

export const settingsSections = [...ownSections, ...companySections] as const;

export type Section = (typeof settingsSections)[number];
type CompanySection = (typeof companySections)[number];

export const isCompanySection = (section: Section): section is CompanySection =>
  companySections.some((one) => one === section);

/** Die Seite eines Bereichs, für `<Link>` und `navigate`. */
export const sectionTarget = (section: Section) =>
  isCompanySection(section)
    ? ({ to: "/admin", search: { section } } as const)
    : ({ to: "/settings", search: { section } } as const);
