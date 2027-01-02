/** Einstellungen, die zum Suchtext passen: der Bereich selbst oder eine Karte darin. */
import type { Section } from "@/features/settings/sections";
import type { SettingsEntry } from "@/features/settings/settings-groups";
import { containsWords } from "@/lib/contains-words";
import { m } from "@/paraglide/messages";

/** Titel der Karten, wo der Titel des Bereichs sie nicht verrät; nur was jeder dort sieht. */
const CARDS: Partial<Record<Section, (() => string)[]>> = {
  profile: [m.settings_signature_details],
  sync: [m.app_passwords_title],
  security: [m.settings_password, m.settings_2fa, m.passkeys_title, m.images_title],
  access: [m.access_devices_title],
  appearance: [
    m.pwa_title,
    m.settings_theme,
    m.settings_language,
    m.settings_mail_list,
    m.settings_conversation,
    m.settings_swipe,
    m.settings_tab_bar,
    m.settings_work_hours,
    m.notifications_title,
    m.shortcuts_title,
  ],
  "company-chat": [m.company_assistant],
  "company-external": [m.company_logos, m.company_calendar_links],
  "company-security": [
    m.company_gateway,
    m.company_exchange,
    m.company_phishing,
    m.company_spam_ai,
  ],
  "company-backup": [m.deleted_retention_title],
};

type SettingHit = { entry: SettingsEntry; card?: string };

export const settingHits = (entries: SettingsEntry[], words: string): SettingHit[] =>
  entries.flatMap((entry): SettingHit[] => {
    if (containsWords(entry.label(), words)) return [{ entry }];
    const titles = CARDS[entry.id]?.map((title) => title()) ?? [];
    const card = titles.find((title) => containsWords(title, words));
    return card ? [{ entry, card }] : [];
  });
