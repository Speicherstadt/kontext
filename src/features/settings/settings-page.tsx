/**
 * Die Einstellungen des eigenen Kontos (`/settings`) und die Verwaltung (`/admin`), was für alle auf
 * dem Server gilt: links die Übersicht, daneben der offene Bereich.
 */

import { lazy, type ReactNode, Suspense } from "react";
import { useAdminRight } from "@/company-core/queries";
import { BackLink } from "@/components/back-link";
import { NeedsNetwork } from "@/components/needs-network";
import { AgentsSection } from "@/features/agents/agents-section";
import { AppIdentitySection } from "@/features/company/app-identity-section";
import { AssistantSection } from "@/features/company/assistant-section";
import { AuditSection } from "@/features/company/audit-section";
import { BackupSection } from "@/features/company/backup-section";
import { BrandingSection } from "@/features/company/branding-section";
import { CalendarLinksSection } from "@/features/company/calendar-links-section";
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
import { SenderLogosSection } from "@/features/company/sender-logos-section";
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
import { useVisibleGroups } from "./section-list";
import type { Section } from "./sections";
import { SecuritySection } from "./security-section";
import { COMPANY_GROUPS, OWN_GROUPS } from "./settings-groups";
import { SettingsNav } from "./settings-nav";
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
  "company-external": () => (
    <>
      <ExternalHintSection />
      <SenderLogosSection />
      <CalendarLinksSection />
    </>
  ),
  "company-smime": () => <SmimeAuthoritiesSection />,
  "company-backup": () => (
    <>
      <BackupSection />
      <RetentionCard />
    </>
  ),
  "company-audit": () => <AuditSection />,
  "company-health": () => <ServerHealthSection />,
  "company-app": () => <AppIdentitySection />,
  "company-branding": () => <BrandingSection />,
  "company-sso": () => <SsoSection />,
  phone: () => <PhoneSettingsSection />,
  migration: () => <MigrationSection />,
};

/** Was nur auf diesem Gerät gilt und darum auch ohne Netz stimmt. */
const ON_DEVICE: readonly Section[] = ["appearance", "about"];

/** Ohne Netz stünde hier sonst, es gebe keine Zugänge, keinen Schlüssel oder keine zweite Stufe. */
const Content = ({ section }: { section: Section }) => {
  const content = CONTENT[section]();
  if (ON_DEVICE.includes(section)) return content;
  return (
    <NeedsNetwork fallback={<p className="m-0 text-[14px] text-muted">{m.offline_not_here()}</p>}>
      {content}
    </NeedsNetwork>
  );
};

/** Der Name eines Bereichs, wie ihn die Übersicht nennt. */
const titleOf = (section: Section) =>
  [...OWN_GROUPS, ...COMPANY_GROUPS]
    .flatMap((group) => group.entries)
    .find((entry) => entry.id === section)!
    .label();

const AREAS = {
  own: { to: "/settings", title: m.nav_settings, first: "profile" },
  company: { to: "/admin", title: m.nav_admin, first: "employees" },
} as const;

export const SettingsPage = ({
  area,
  section,
}: {
  area: keyof typeof AREAS;
  section: Section | undefined;
}) => {
  const denied = useAdminRight() === false && area === "company";
  // Ohne das Recht steht neben dem Hinweis die eigene Übersicht statt einer leeren.
  const shown = denied ? "own" : area;
  const { to, title, first } = AREAS[shown];
  const groups = useVisibleGroups()[shown];
  const current = section ?? first;
  return (
    <>
      <SettingsNav
        title={title()}
        groups={groups}
        current={current}
        hiddenOnPhone={Boolean(section)}
      />
      <main
        key={current}
        className={cn(
          "enter-content h-full min-w-0 flex-1 overflow-y-auto",
          section ? "block" : "hidden md:block",
        )}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-6 px-4 pt-3 pb-12 md:px-8 md:pt-9">
          <BackLink to={to}>{title()}</BackLink>
          <h2 className="m-0 text-[22px] font-semibold">{titleOf(current)}</h2>
          {denied ? (
            <p className="m-0 text-[14px] text-muted">{m.company_forbidden()}</p>
          ) : (
            <Suspense fallback={<p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>}>
              <Content section={current} />
            </Suspense>
          )}
        </div>
      </main>
    </>
  );
};
