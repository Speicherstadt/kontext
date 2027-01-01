/**
 * Welche Bereiche der Einstellungen und der Verwaltung jemand sieht: für die Übersichten
 * (settings-page.tsx) und die Suche über alles (features/search). Ohne die Bereiche selbst, damit die
 * Suche sie nicht mitlädt.
 */
import { useStalwartEdition } from "@/company-core/edition";
import { useAdminRight, useIsCompanyAdmin } from "@/company-core/queries";
import { useExternalAccounts } from "@/external-accounts/queries";
import { usePhone } from "@/features/phone/queries";
import type { Section } from "./sections";
import {
  COMPANY_GROUPS,
  OWN_GROUPS,
  type SettingsEntry,
  type SettingsGroup,
} from "./settings-groups";

export type SettingsFacts = {
  /** Darf die Firma verwalten. */
  admin: boolean;
  /** Other mailboxes need the server's Stalwart key; without it the entry is left out. */
  external: boolean;
  /**
   * Restoring deleted items, Serverzustand, the company logo and sign-in with the company account
   * are Stalwart Enterprise's. Masked addresses are in every edition since Stalwart 1.1.1; their
   * page says so where an older Stalwart refuses them.
   */
  enterprise: boolean;
  /** Telephony needs LiveKit on the server; without it the section has nothing to set. */
  phone: boolean;
};

const ENTERPRISE: Section[] = ["deleted", "company-health", "company-branding", "company-sso"];

const visibleGroups = ({ admin, external, enterprise, phone }: SettingsFacts) => {
  const offered = ({ id }: SettingsEntry) =>
    (id !== "accounts" || external) &&
    (id !== "phone" || phone) &&
    (!ENTERPRISE.includes(id) || enterprise);
  const available = (groups: SettingsGroup[]) =>
    groups.map((group) => ({ ...group, entries: group.entries.filter(offered) }));
  return { own: available(OWN_GROUPS), company: admin ? available(COMPANY_GROUPS) : [] };
};

const entriesOf = (groups: SettingsGroup[]) => groups.flatMap(({ entries }) => entries);

export const visibleSections = (facts: SettingsFacts) => {
  const { own, company } = visibleGroups(facts);
  return { own: entriesOf(own), company: entriesOf(company) };
};

const useSettingsFacts = (): SettingsFacts => ({
  admin: useIsCompanyAdmin(),
  external: useExternalAccounts().data !== null,
  enterprise: useStalwartEdition() === "enterprise",
  phone: usePhone().enabled,
});

/**
 * Solange die Antwort auf das Recht fehlt, steht die Verwaltung da: Bei einer Störung wäre ihre Übersicht
 * sonst leer, und ohne das Recht führt die Seite gleich weg (src/routes/_app/admin.tsx).
 */
export const useVisibleGroups = () =>
  visibleGroups({ ...useSettingsFacts(), admin: useAdminRight() !== false });

export const useVisibleSections = () => visibleSections(useSettingsFacts());
