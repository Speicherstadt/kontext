/**
 * Settings of the own account: name, signatures, out-of-office reply, deputy, mail rules,
 * password and 2FA, who has access, AI agents, look, about Kontext.
 */
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { AgentsSection } from "@/features/agents/agents-section";
import { AssistantSection } from "@/features/company/assistant-section";
import { AuditSection } from "@/features/company/audit-section";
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
import { RulesSection } from "@/features/rules/rules-section";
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
import { COMPANY, type Entry, OWN, type Section, useVisibleSections } from "./section-list";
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
  "company-chat": () => (
    <>
      <ChatSection />
      <AssistantSection />
    </>
  ),
  "company-security": () => (
    <>
      <CompanySecuritySection />
      <EncryptionGatewaySection />
      <ExchangeSection />
      <PhishingReportSection />
      <SpamAiSection />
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
  "company-audit": () => <AuditSection />,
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

export const SettingsPage = ({ section }: { section: Section | undefined }) => {
  const current = section ?? "profile";
  const { own, company } = useVisibleSections();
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
          {company.length > 0 ? (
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
