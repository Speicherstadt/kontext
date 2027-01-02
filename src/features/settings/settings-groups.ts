/**
 * Die Übersichten der Einstellungen und der Verwaltung: jeder Bereich in der Gruppe, in der man ihn
 * sucht. Die eigenen für alle, die der Firma nur mit dem Recht für die Firmenverwaltung
 * (section-list.ts).
 */
import {
  Activity,
  AppWindow,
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
import { m } from "@/paraglide/messages";
import type { Section } from "./sections";

export type SettingsEntry = { id: Section; label: () => string; icon: LucideIcon };

export type SettingsGroup = { label: () => string; entries: SettingsEntry[] };

export const OWN_GROUPS: SettingsGroup[] = [
  {
    label: m.settings_group_account,
    entries: [
      { id: "profile", label: m.settings_profile, icon: User },
      { id: "appearance", label: m.settings_appearance, icon: Palette },
    ],
  },
  {
    label: m.settings_group_mail,
    entries: [
      { id: "signature", label: m.settings_signature, icon: PenLine },
      { id: "vacation", label: m.settings_vacation, icon: Palmtree },
      { id: "deputy", label: m.settings_deputy, icon: Handshake },
      { id: "rules", label: m.settings_rules, icon: ListFilter },
      { id: "snippets", label: m.settings_snippets, icon: TextQuote },
      { id: "accounts", label: m.settings_external, icon: AtSign },
      { id: "masked-email", label: m.settings_masked, icon: VenetianMask },
      { id: "deleted", label: m.deleted_title, icon: ArchiveRestore },
    ],
  },
  {
    label: m.settings_group_security,
    entries: [
      { id: "security", label: m.settings_security, icon: KeyRound },
      { id: "access", label: m.settings_access, icon: MonitorSmartphone },
      { id: "encryption", label: m.settings_encryption, icon: LockKeyhole },
    ],
  },
  {
    label: m.settings_group_apps,
    entries: [
      { id: "sync", label: m.settings_sync, icon: RefreshCw },
      { id: "agents", label: m.settings_agents, icon: Bot },
      { id: "about", label: m.about_title, icon: Info },
    ],
  },
];

export const COMPANY_GROUPS: SettingsGroup[] = [
  {
    label: m.settings_group_company_people,
    entries: [
      { id: "employees", label: m.company_employees, icon: Users },
      { id: "mailboxes", label: m.company_mailboxes, icon: Inbox },
      { id: "resources", label: m.company_resources, icon: DoorOpen },
      { id: "migration", label: m.company_migration, icon: Truck },
    ],
  },
  {
    label: m.settings_group_company_look,
    entries: [
      { id: "company-app", label: m.company_app, icon: AppWindow },
      { id: "company-branding", label: m.company_branding, icon: Stamp },
      { id: "company-signature", label: m.company_signature, icon: Signature },
      { id: "company-legal", label: m.company_legal, icon: Scale },
      { id: "company-vacation", label: m.company_vacation_templates, icon: Palmtree },
    ],
  },
  {
    label: m.settings_group_security,
    entries: [
      { id: "company-security", label: m.company_security, icon: ShieldCheck },
      { id: "company-external", label: m.company_external, icon: Globe },
      { id: "company-smime", label: m.company_smime, icon: BadgeCheck },
      { id: "company-sso", label: m.company_sso, icon: LogIn },
      { id: "company-idle", label: m.company_idle, icon: Timer },
      { id: "company-audit", label: m.company_audit, icon: ScrollText },
    ],
  },
  {
    label: m.settings_group_company_operation,
    entries: [
      { id: "company-chat", label: m.company_chat, icon: MessagesSquare },
      { id: "phone", label: m.phone_settings, icon: Phone },
      { id: "company-backup", label: m.company_backup, icon: DatabaseBackup },
      { id: "company-health", label: m.company_health, icon: Activity },
    ],
  },
];
