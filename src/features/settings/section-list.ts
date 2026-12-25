/**
 * Die Bereiche der Einstellungen mit Titel und Symbol, und welche davon jemand sieht: für die
 * Navigation (settings-page.tsx) und die Suche über alles (features/search). Ohne die Bereiche
 * selbst, damit die Suche sie nicht mitlädt.
 */
import {
  Activity,
  ArchiveRestore,
  AtSign,
  BadgeCheck,
  Bot,
  DatabaseBackup,
  DoorOpen,
  Globe,
  Handshake,
  Inbox,
  Info,
  KeyRound,
  ListFilter,
  LockKeyhole,
  LogIn,
  type LucideIcon,
  MessagesSquare,
  MonitorSmartphone,
  Palette,
  Palmtree,
  PenLine,
  Phone,
  RefreshCw,
  Scale,
  ScrollText,
  ShieldCheck,
  Signature,
  Stamp,
  TextQuote,
  Timer,
  Truck,
  User,
  Users,
  VenetianMask,
} from "lucide-react";
import { useStalwartEdition } from "@/company-core/edition";
import { useIsCompanyAdmin } from "@/company-core/queries";
import { useExternalAccounts } from "@/external-accounts/queries";
import { usePhone } from "@/features/phone/queries";
import { m } from "@/paraglide/messages";
import type { settingsSections } from "./sections";

export type Section = (typeof settingsSections)[number];

export type Entry = { id: Section; label: () => string; icon: LucideIcon };

export const OWN: Entry[] = [
  { id: "profile", label: m.settings_profile, icon: User },
  { id: "signature", label: m.settings_signature, icon: PenLine },
  { id: "accounts", label: m.settings_external, icon: AtSign },
  { id: "vacation", label: m.settings_vacation, icon: Palmtree },
  { id: "deputy", label: m.settings_deputy, icon: Handshake },
  { id: "rules", label: m.settings_rules, icon: ListFilter },
  { id: "snippets", label: m.settings_snippets, icon: TextQuote },
  { id: "sync", label: m.settings_sync, icon: RefreshCw },
  { id: "security", label: m.settings_security, icon: KeyRound },
  { id: "access", label: m.settings_access, icon: MonitorSmartphone },
  { id: "encryption", label: m.settings_encryption, icon: LockKeyhole },
  { id: "masked-email", label: m.settings_masked, icon: VenetianMask },
  { id: "agents", label: m.settings_agents, icon: Bot },
  { id: "appearance", label: m.settings_appearance, icon: Palette },
  { id: "deleted", label: m.deleted_title, icon: ArchiveRestore },
  { id: "about", label: m.about_title, icon: Info },
];

/** The Firmenverwaltung, only for accounts with that right. */
export const COMPANY: Entry[] = [
  { id: "employees", label: m.company_employees, icon: Users },
  { id: "mailboxes", label: m.company_mailboxes, icon: Inbox },
  { id: "resources", label: m.company_resources, icon: DoorOpen },
  { id: "company-signature", label: m.company_signature, icon: Signature },
  { id: "company-legal", label: m.company_legal, icon: Scale },
  { id: "company-vacation", label: m.company_vacation_templates, icon: Palmtree },
  { id: "company-chat", label: m.company_chat, icon: MessagesSquare },
  { id: "company-security", label: m.company_security, icon: ShieldCheck },
  { id: "company-idle", label: m.company_idle, icon: Timer },
  { id: "company-external", label: m.company_external, icon: Globe },
  { id: "company-smime", label: m.company_smime, icon: BadgeCheck },
  { id: "company-backup", label: m.company_backup, icon: DatabaseBackup },
  { id: "company-audit", label: m.company_audit, icon: ScrollText },
  { id: "company-health", label: m.company_health, icon: Activity },
  { id: "company-branding", label: m.company_branding, icon: Stamp },
  { id: "company-sso", label: m.company_sso, icon: LogIn },
  { id: "phone", label: m.phone_settings, icon: Phone },
  { id: "migration", label: m.company_migration, icon: Truck },
];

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

export const visibleSections = ({ admin, external, enterprise, phone }: SettingsFacts) => {
  const offered = ({ id }: Entry) =>
    (id !== "accounts" || external) &&
    (id !== "phone" || phone) &&
    (!ENTERPRISE.includes(id) || enterprise);
  return { own: OWN.filter(offered), company: admin ? COMPANY.filter(offered) : [] };
};

export const useVisibleSections = () =>
  visibleSections({
    admin: useIsCompanyAdmin(),
    external: useExternalAccounts().data !== null,
    enterprise: useStalwartEdition() === "enterprise",
    phone: usePhone().enabled,
  });
