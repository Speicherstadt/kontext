/**
 * Settings of the own account: name, signatures, out-of-office reply, deputy, mail rules,
 * password and 2FA, who has access, AI agents, look, about Kontext.
 */
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArchiveRestore,
  AtSign,
  BadgeCheck,
  Bot,
  ChevronLeft,
  ChevronRight,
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
  ShieldCheck,
  Signature,
  Sparkles,
  Stamp,
  TextQuote,
  Timer,
  Truck,
  User,
  Users,
  VenetianMask,
} from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import { useStalwartEdition } from "@/company-core/edition";
import { useIsCompanyAdmin } from "@/company-core/queries";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { useExternalAccounts } from "@/external-accounts/queries";
import { AgentsSection } from "@/features/agents/agents-section";
import { useAgentsAllowed } from "@/features/agents/api";
import { AgentsSwitchSection } from "@/features/company/agents-switch-section";
import { AiAccessSection } from "@/features/company/ai-access-section";
import { AssistantSection } from "@/features/company/assistant-section";
import { BackupSection } from "@/features/company/backup-section";
import { BrandingSection } from "@/features/company/branding-section";
import { ChatSection } from "@/features/company/chat-section";
import { EmployeesSection } from "@/features/company/employees-section";
import { EncryptionGatewaySection } from "@/features/company/encryption-gateway-section";
import { ExchangeSection } from "@/features/company/exchange-section";
import { ExternalHintSection } from "@/features/company/external-hint-section";
import { IdleLogoutSection } from "@/features/company/idle-logout-section";
import { LegalFooterSection } from "@/features/company/legal-footer-section";
import { MailboxesSection } from "@/features/company/mailboxes-section";
import { MigrationSection } from "@/features/company/migration-section";
import { PhishingReportSection } from "@/features/company/phishing-report-section";
import { ResourcesSection } from "@/features/company/resources-section";
import { SecuritySection as CompanySecuritySection } from "@/features/company/security-section";
import { ServerHealthSection } from "@/features/company/server-health-section";
import { SmimeAuthoritiesSection } from "@/features/company/smime-authorities-section";
import { SpamAiSection } from "@/features/company/spam-ai-section";
import { SsoSection } from "@/features/company/sso-section";
import { VacationTemplatesSection } from "@/features/company/vacation-templates-section";
import { RetentionCard } from "@/features/deleted-items/deleted-items-admin";
import { DeletedItemsSection } from "@/features/deleted-items/deleted-items-section";
import { ExternalSection } from "@/features/external/external-section";
import { usePhone } from "@/features/phone/queries";
import { RulesSection } from "@/features/rules/rules-section";
import type { settingsSections } from "@/features/settings/sections";
import { SnippetsSection } from "@/features/snippets/snippets-section";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { AboutSection } from "./about-section";
import { AccessSection } from "./access-section";
import { AppPasswordsCard } from "./app-passwords-card";
import { AppearanceSection } from "./appearance-section";
import { DeputySection } from "./deputy-section";
import { MaskedEmailSection } from "./masked-email-section";
import { ProfileSection } from "./profile-section";
import { SecuritySection } from "./security-section";
import { SignatureDetailsCard } from "./signature-details-card";
import { SyncSection } from "./sync-section";
import { VacationSection } from "./vacation-section";

// OpenPGP comes with its section only.
const EncryptionSection = lazy(() =>
  import("./encryption-section").then((module) => ({ default: module.EncryptionSection })),
);
// The signature editors bring the mail editor (Tiptap): loaded when their section opens.
const SignatureSection = lazy(() =>
  import("./signature-section").then((module) => ({ default: module.SignatureSection })),
);
const PhoneSettingsSection = lazy(() =>
  import("@/features/phone/phone-settings").then((module) => ({
    default: module.PhoneSettingsSection,
  })),
);
const CompanySignatureSection = lazy(() =>
  import("@/features/company/signature-section").then((module) => ({
    default: module.CompanySignatureSection,
  })),
);

type Section = (typeof settingsSections)[number];

type Entry = { id: Section; label: () => string; icon: LucideIcon };

const OWN: Entry[] = [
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
const COMPANY: Entry[] = [
  { id: "employees", label: m.company_employees, icon: Users },
  { id: "mailboxes", label: m.company_mailboxes, icon: Inbox },
  { id: "resources", label: m.company_resources, icon: DoorOpen },
  { id: "company-signature", label: m.company_signature, icon: Signature },
  { id: "company-legal", label: m.company_legal, icon: Scale },
  { id: "company-vacation", label: m.company_vacation_templates, icon: Palmtree },
  { id: "company-chat", label: m.company_chat, icon: MessagesSquare },
  { id: "company-ai", label: m.company_ai, icon: Sparkles },
  { id: "company-security", label: m.company_security, icon: ShieldCheck },
  { id: "company-idle", label: m.company_idle, icon: Timer },
  { id: "company-external", label: m.company_external, icon: Globe },
  { id: "company-smime", label: m.company_smime, icon: BadgeCheck },
  { id: "company-backup", label: m.company_backup, icon: DatabaseBackup },
  { id: "company-health", label: m.company_health, icon: Activity },
  { id: "company-branding", label: m.company_branding, icon: Stamp },
  { id: "company-sso", label: m.company_sso, icon: LogIn },
  { id: "phone", label: m.phone_settings, icon: Phone },
  { id: "migration", label: m.company_migration, icon: Truck },
];

const CONTENT: Record<Section, () => ReactNode> = {
  profile: () => (
    <>
      <ProfileSection />
      <SignatureDetailsCard />
    </>
  ),
  signature: () => <SignatureSection />,
  accounts: () => <ExternalSection />,
  vacation: () => <VacationSection />,
  deputy: () => <DeputySection />,
  rules: () => <RulesSection />,
  snippets: () => <SnippetsSection />,
  sync: () => (
    <>
      <SyncSection />
      <AppPasswordsCard />
    </>
  ),
  security: () => <SecuritySection />,
  access: () => <AccessSection />,
  encryption: () => <EncryptionSection />,
  "masked-email": () => <MaskedEmailSection />,
  agents: () => <AgentsSection />,
  appearance: () => <AppearanceSection />,
  deleted: () => <DeletedItemsSection />,
  about: () => <AboutSection />,
  employees: () => <EmployeesSection />,
  mailboxes: () => <MailboxesSection />,
  resources: () => <ResourcesSection />,
  "company-signature": () => <CompanySignatureSection />,
  "company-legal": () => <LegalFooterSection />,
  "company-vacation": () => <VacationTemplatesSection />,
  "company-chat": () => <ChatSection />,
  "company-ai": () => (
    <>
      <AiAccessSection />
      <AssistantSection />
      <SpamAiSection />
      <AgentsSwitchSection />
    </>
  ),
  "company-security": () => (
    <>
      <CompanySecuritySection />
      <EncryptionGatewaySection />
      <ExchangeSection />
      <PhishingReportSection />
    </>
  ),
  "company-idle": () => <IdleLogoutSection />,
  "company-external": () => <ExternalHintSection />,
  "company-smime": () => <SmimeAuthoritiesSection />,
  "company-backup": () => (
    <>
      <BackupSection />
      <RetentionCard />
    </>
  ),
  "company-health": () => <ServerHealthSection />,
  "company-branding": () => <BrandingSection />,
  "company-sso": () => <SsoSection />,
  phone: () => <PhoneSettingsSection />,
  migration: () => <MigrationSection />,
};

const SectionLinks = ({ entries, current }: { entries: Entry[]; current: Section }) => (
  <ul className="m-0 flex list-none flex-col gap-px p-0">
    {entries.map(({ id, label, icon: Icon }) => (
      <li key={id}>
        <Link
          to="/settings"
          search={{ section: id }}
          aria-current={id === current ? "page" : undefined}
          className={cn(
            "flex h-11 items-center gap-2.5 rounded-lg px-2.5 text-[16px] no-underline hover:bg-hover md:h-8 md:text-[14px]",
            id === current ? "md:bg-subtle md:font-medium md:text-fg" : "md:text-muted",
            "text-fg",
          )}
        >
          <Icon size={16} />
          <span className="flex-1">{label()}</span>
          <ChevronRight size={16} className="text-muted md:hidden" />
        </Link>
      </li>
    ))}
  </ul>
);

/** The entries this server and its license have something for. */
const useEntries = (): { own: Entry[]; company: Entry[] } => {
  // Other mailboxes need the server's Stalwart key; without it the entry is left out.
  const { data: external } = useExternalAccounts();
  // Restoring deleted items is Stalwart Enterprise's. Masked addresses are in every edition since
  // Stalwart 1.1.1; their page says so where an older Stalwart refuses them.
  const enterprise = useStalwartEdition() === "enterprise";
  const agents = useAgentsAllowed();
  const own = OWN.filter(
    (entry) =>
      (entry.id !== "accounts" || external !== null) &&
      (entry.id !== "deleted" || enterprise) &&
      (entry.id !== "agents" || agents),
  );
  // Telephony needs LiveKit on the server; without it the section has nothing to set.
  const phone = usePhone().enabled;
  const company = COMPANY.filter(
    (entry) =>
      (entry.id !== "phone" || phone) &&
      // Serverzustand, the company logo and sign-in with the company account are Stalwart
      // Enterprise's.
      (!["company-health", "company-branding", "company-sso"].includes(entry.id) || enterprise),
  );
  return { own, company };
};

export const SettingsPage = ({ section }: { section: Section | undefined }) => {
  const current = section ?? "profile";
  const admin = useIsCompanyAdmin();
  const { own, company } = useEntries();
  const title = [...OWN, ...COMPANY].find((s) => s.id === current)!.label();
  return (
    <>
      <nav
        aria-label={m.nav_settings()}
        className={cn(
          "h-full w-full shrink-0 flex-col gap-4 border-border bg-bg px-3 py-4 md:w-sidebar md:border-r md:bg-side",
          section ? "hidden md:flex" : "flex",
        )}
      >
        <h1 className="m-0 px-2.5 text-[30px] leading-tight font-semibold md:text-[18px]">
          {m.nav_settings()}
        </h1>
        {/* Own sections and the Firmenverwaltung are taller than a phone: they scroll, the tab bar stays. */}
        <div className="-mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3">
          <div className="px-2.5 text-[12px] font-medium text-muted">{m.settings_my_account()}</div>
          <SectionLinks entries={own} current={current} />
          {admin ? (
            <div className="flex flex-col gap-1">
              <div className="px-2.5 text-[12px] font-medium text-muted">{m.company_heading()}</div>
              <SectionLinks entries={company} current={current} />
            </div>
          ) : null}
        </div>
        <div className="-mx-3 -mb-4">
          <TabBar />
        </div>
      </nav>
      <main
        className={cn(
          "h-full min-w-0 flex-1 overflow-y-auto",
          section ? "block" : "hidden md:block",
        )}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-6 px-4 pt-3 pb-12 md:px-8 md:pt-9">
          <Link
            to="/settings"
            search={{}}
            className="flex items-center gap-1 text-[14px] text-muted no-underline md:hidden"
          >
            <ChevronLeft size={20} /> {m.nav_settings()}
          </Link>
          <h2 className="m-0 text-[22px] font-semibold">{title}</h2>
          <Suspense fallback={<p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>}>
            {CONTENT[current]()}
          </Suspense>
        </div>
      </main>
    </>
  );
};
