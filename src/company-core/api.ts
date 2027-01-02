/**
 * The Firmenverwaltung's calls to the Kontext server (/api/company, server/company/routes.ts).
 * Unlike mail, contacts and calendar this is not JMAP: the server works with its own Stalwart key.
 */

import type { OpenDeadline } from "@/lib/open-deadline";
import type { SentCopy } from "@/lib/sent-copy";
import type { StoredSignature } from "@/lib/signature-book";
import type { Category } from "../../server/categories/categories";
import type {
  Company as CompanyData,
  Employee,
  SharedMailbox,
} from "../../server/company/accounts";
import type { AuditFilter, AuditPage } from "../../server/company/audit-actions";
import type { AuditSetup } from "../../server/company/audit-routes";
import type { BackupSettings, BackupView } from "../../server/company/backup-schema";
import type { DeletedAccount, DeletedAccountsView } from "../../server/company/deleted-accounts";
import type { GatewayView, NewKey } from "../../server/company/encryption-gateway";
import type { FolderName } from "../../server/company/mailstore";
import type {
  NewResource,
  Resource,
  ResourceBooking,
  ResourceKind,
  ResourceUpdate,
} from "../../server/company/resources";
import type { SearchIndexStatus } from "../../server/company/search-index";
import type { Check } from "../../server/company/security";
import type { Period } from "../../server/company/server-health";
import type { ServerHealthView } from "../../server/company/server-health-routes";
import type { SwitchView } from "../../server/company/setting-switch";
import type { Job } from "../../server/migration/jobs";
import type { ProviderId } from "../../server/migration/providers";
import type { Sync } from "../../server/migration/syncs";
import type { Vacation } from "../../server/rules/filters";
import type { Rule } from "../../server/rules/script";

export type { Employee, SharedMailbox };
/** A move as the server sends it (dates as text). */
export type Migration = Omit<Job, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};
export type Company = CompanyData & { selfId: string };
/** A move over IMAP as the server sends it (no password, dates as text). */
export type MailSync = Omit<Sync, "secret" | "createdAt" | "updatedAt" | "lastRunAt"> & {
  lastRunAt: string | null;
};

export type NewEmployee = {
  email: string;
  fullName: string;
  admin: boolean;
  mailboxIds: string[];
};
export type EmployeeChange = Partial<{
  fullName: string;
  aliases: string[];
  mailboxIds: string[];
  admin: boolean;
  active: boolean;
}>;
export type NewMailbox = {
  email: string;
  description: string;
  memberIds: string[];
  readerIds: string[];
  /** „Gesendete Mails ablegen“ (lib/sent-copy.ts); the default when left out. */
  sentCopy?: SentCopy;
  /** „An offene Mails erinnern“ (lib/open-deadline.ts); aus, wenn es fehlt. */
  openDeadline?: OpenDeadline;
};
export type MailboxChange = Partial<{
  description: string;
  aliases: string[];
  memberIds: string[];
  readerIds: string[];
  sentCopy: SentCopy;
  openDeadline: OpenDeadline;
}>;

/** Eine Anfrage unter /api/company; der Fehler trägt den HTTP-Status, ohne Antwort keinen. */
export const send = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/company${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok)
    throw Object.assign(new Error(result.error ?? String(response.status)), {
      status: response.status,
    });
  return result;
};

/**
 * null, wenn das Recht fehlt oder die Anmeldung endete. Als Wert statt als Fehler ersetzt es, was schon
 * geladen war; bei jedem anderen Fehler bleibt der letzte Stand.
 */
export const unlessDenied = <T>(answer: Promise<T>): Promise<T | null> =>
  answer.catch((error: Error & { status?: number }) => {
    if (error.status === 401 || error.status === 403) return null;
    throw error;
  });

/**
 * Whether the signed-in user may use the Firmenverwaltung (off on servers without the key). Antwortet
 * der Server gerade nicht, ist es ein Fehler: Dann gilt weiter, was schon bekannt ist. Ohne
 * STALWART_ADMIN_KEY gibt es die Route nicht; ihr Pfad führt dann auf die Seite der App.
 */
export const isCompanyAdmin = async (): Promise<boolean> => {
  const response = await fetch("/api/company/me", { credentials: "same-origin" });
  // Endete die Sitzung, führt die App zur Anmeldung und danach auf dieselbe Seite zurück.
  if (response.status >= 500 || response.status === 401) throw new Error(String(response.status));
  const json = response.headers.get("content-type")?.includes("application/json");
  if (!response.ok || !json) return false;
  return Boolean(((await response.json()) as { admin?: boolean }).admin);
};

export const getCompany = () => unlessDenied(send<Company>("GET", ""));

export const createEmployee = (employee: NewEmployee) =>
  send<{ id: string; password: string }>("POST", "/employees", employee);

export const updateEmployee = (id: string, change: EmployeeChange) =>
  send<{ ok: true }>("PATCH", `/employees/${encodeURIComponent(id)}`, change);

export const resetPassword = (id: string) =>
  send<{ password: string }>("POST", `/employees/${encodeURIComponent(id)}/password`);

export const resetTwoFactor = (id: string) =>
  send<{ ok: true }>("DELETE", `/employees/${encodeURIComponent(id)}/two-factor`);

/** Every colleague sees when everyone is busy; the number of calendars changed. */
export const showAvailabilityToAll = () =>
  send<{ calendars: number }>("POST", "/employees/availability");

export const getEmployeeVacation = (id: string) =>
  send<Vacation & { departed: boolean }>("GET", `/employees/${encodeURIComponent(id)}/vacation`);

export const setEmployeeVacation = (id: string, vacation: Vacation) =>
  send<{ ok: true }>("PUT", `/employees/${encodeURIComponent(id)}/vacation`, vacation);

export type Offboarding = {
  handoverTo: string | null;
  forwardTo: string | null;
  reply: { subject: string; text: string } | null;
};

export const offboard = (id: string, offboarding: Offboarding) =>
  send<{ ok: true }>("POST", `/employees/${encodeURIComponent(id)}/offboarding`, offboarding);

/** Final, unless Stalwart Enterprise keeps it for a while (server/company/deleted-accounts.ts). */
export const deleteEmployee = (id: string) =>
  send<{ ok: true }>("DELETE", `/employees/${encodeURIComponent(id)}`);

export type { DeletedAccount, DeletedAccountsView };

/** Only with Stalwart Enterprise; 403 otherwise. */
export const getDeletedAccounts = () => send<DeletedAccountsView>("GET", "/deleted-accounts");

/** A recovered person gets a new password; a shared mailbox none (null). */
export const restoreDeletedAccount = (id: string) =>
  send<{ password: string | null }>("POST", `/deleted-accounts/${encodeURIComponent(id)}/restore`);

/** How long Stalwart keeps deleted accounts; 0: not at all. */
export const saveDeletedAccountsRetention = (days: number) =>
  send<DeletedAccountsView>("PUT", "/deleted-accounts/retention", { days });

/** The template for new mails, the others, and which one replies get (null: the same). */
export type SignatureTemplates = StoredSignature & {
  more: StoredSignature[];
  reply: string | null;
};

export const getSignature = () => send<SignatureTemplates>("GET", "/signature");

export type SecurityReport = {
  https: Check | null;
  domains: { domain: string; checks: Check[] }[];
};

/** What the search index still has to take in (server/company/search-index.ts). */
export const getSearchIndex = () =>
  send<SearchIndexStatus & { known: boolean }>("GET", "/search-index");

/** How safe the company's mail travels (server/company/security.ts). */
export const getSecurity = () => send<SecurityReport>("GET", "/security");

/** Serverzustand from Stalwart Enterprise (server/company/server-health-routes.ts). */
export const getServerHealth = (period: Period) =>
  send<ServerHealthView>("GET", `/server-health?period=${period}`);

export type { BackupSettings, BackupView };

/** The Datensicherung as the host reports it (server/company/backup.ts). */
export const getBackup = () => send<BackupView>("GET", "/backup");

export const saveBackupSettings = (settings: BackupSettings) =>
  send<BackupSettings>("PUT", "/backup/settings", settings);

/** "Jetzt sichern": the host starts it within moments; 409 while one runs. */
export const runBackup = () => send<{ ok: true }>("POST", "/backup/run");

/** How long the team chat keeps messages, in days; 0: for ever. */
/** An S/MIME authority the company trusts (server/smime/authorities.ts). */
export type SmimeAuthority = {
  fingerprint: string;
  subject: string;
  issuer: string;
  notBefore: string;
  notAfter: string;
  selfSigned: boolean;
  addedBy: string;
  createdAt: string;
};

export const getSmimeAuthorities = () =>
  send<{ authorities: SmimeAuthority[] }>("GET", "/smime-authorities");

/** `certificate`: PEM, or DER in base64. */
export const addSmimeAuthority = (certificate: string) =>
  send<{ authorities: SmimeAuthority[] }>("POST", "/smime-authorities", { certificate });

export const removeSmimeAuthority = (fingerprint: string) =>
  send<{ authorities: SmimeAuthority[] }>(
    "DELETE",
    `/smime-authorities/${encodeURIComponent(fingerprint)}`,
  );

/** Mails beim Versand verschlüsseln (server/company/encryption-gateway.ts). */
export const getEncryptionGateway = () => send<GatewayView>("GET", "/encryption-gateway");

export const setEncryptionGateway = (enabled: boolean) =>
  send<GatewayView>("PUT", "/encryption-gateway", { enabled });

export const addRecipientKey = (key: NewKey) =>
  send<GatewayView>("POST", "/encryption-gateway/keys", key);

export const removeRecipientKey = (id: string) =>
  send<GatewayView>("DELETE", `/encryption-gateway/keys/${encodeURIComponent(id)}`);

/** Logos der Absender (server/company/sender-logos.ts). */
export const getSenderLogos = () => send<{ enabled: boolean }>("GET", "/sender-logos");

export const setSenderLogos = (enabled: boolean) =>
  send<{ enabled: boolean }>("PUT", "/sender-logos", { enabled });

/** Exchange und ActiveSync (server/company/exchange.ts). */
export const getExchange = () => send<SwitchView>("GET", "/exchange");

export const setExchange = (enabled: boolean) => send<SwitchView>("PUT", "/exchange", { enabled });

/** Kalender-Links für Externe (server/company/calendar-links.ts). */
export const getCalendarLinksSwitch = () => send<SwitchView>("GET", "/calendar-links");

export const setCalendarLinksSwitch = (enabled: boolean) =>
  send<SwitchView>("PUT", "/calendar-links", { enabled });

export const getChatRetention = () => send<{ days: number }>("GET", "/chat-retention");

export const saveChatRetention = (days: number) =>
  send<{ days: number; removed: number }>("PUT", "/chat-retention", { days });

const auditQuery = (filter: AuditFilter, limit: number, before: number | null) =>
  new URLSearchParams({
    limit: String(limit),
    ...(filter.person ? { person: filter.person } : {}),
    ...(filter.area ? { area: filter.area } : {}),
    ...(before ? { before: String(before) } : {}),
  });

/** Eine Seite des Protokolls, die neuesten Einträge zuerst; `before` ist das `next` der Seite davor. */
export const listAudit = (filter: AuditFilter, before: number | null, limit = 50) =>
  send<AuditPage>("GET", `/audit?${auditQuery(filter, limit, before)}`);

export const getAuditSetup = () => unlessDenied(send<AuditSetup>("GET", "/audit/setup"));

export const saveAuditRetention = (days: number) =>
  send<{ days: number; removed: number }>("PUT", "/audit/retention", { days });

export const saveSignature = (templates: SignatureTemplates & { apply: boolean }) =>
  send<{ updated: number }>("PUT", "/signature", templates);

export const createMailbox = (mailbox: NewMailbox) =>
  send<{ id: string }>("POST", "/mailboxes", mailbox);

export type { NewResource, Resource, ResourceBooking, ResourceKind, ResourceUpdate };

/** Räume und Geräte (server/company/resources.ts). */
export const getResources = () =>
  unlessDenied(send<{ resources: Resource[] }>("GET", "/resources"));

export const createResource = (resource: NewResource) =>
  send<{ id: string }>("POST", "/resources", resource);

export const updateResource = ({ id, ...patch }: ResourceUpdate & { id: string }) =>
  send<{ ok: true }>("PUT", `/resources/${encodeURIComponent(id)}`, patch);

export const deleteResource = (id: string) =>
  send<{ ok: true }>("DELETE", `/resources/${encodeURIComponent(id)}`);

export const updateMailbox = (id: string, change: MailboxChange) =>
  send<{ ok: true }>("PATCH", `/mailboxes/${encodeURIComponent(id)}`, change);

/** Whose rules the admin keeps: a shared mailbox or an employee's own mailbox. */
export type RulesOwner = { kind: "mailboxes" | "employees"; id: string };

const rulesPath = ({ kind, id }: RulesOwner) => `/${kind}/${encodeURIComponent(id)}/rules`;

export const getAccountRules = (owner: RulesOwner) =>
  send<{ rules: Rule[]; folders: FolderName[]; categories: Category[] }>("GET", rulesPath(owner));

export const setAccountRules = (owner: RulesOwner, rules: Rule[]) =>
  send<{ ok: true }>("PUT", rulesPath(owner), { rules });

export const applyAccountRule = (owner: RulesOwner, rule: Rule) =>
  send<{ changed: number }>("POST", `${rulesPath(owner)}/apply`, { rule });

export const listMigrations = () => unlessDenied(send<Migration[]>("GET", "/migrations"));

export const createMigration = (input: { accountId: string; fileName: string; size: number }) =>
  send<Migration>("POST", "/migrations", input);

/** One piece of the file; on a mismatch the server says how much it has. */
export const sendPiece = async (id: string, offset: number, piece: Blob) => {
  const response = await fetch(
    `/api/company/migrations/${encodeURIComponent(id)}/file?offset=${offset}`,
    { method: "PUT", credentials: "same-origin", body: piece },
  );
  const body = (await response.json().catch(() => ({}))) as { received?: number; error?: string };
  if (response.ok || response.status === 409) return { received: body.received ?? offset };
  throw new Error(body.error ?? String(response.status));
};

export const retryMigration = (id: string) =>
  send<{ status: string }>("POST", `/migrations/${encodeURIComponent(id)}/retry`);

export const listSyncs = () => unlessDenied(send<MailSync[]>("GET", "/syncs"));

export const createSync = (input: {
  accountId: string;
  provider: ProviderId;
  host?: string;
  port?: number;
  login: string;
  password: string;
}) => send<MailSync>("POST", "/syncs", input);

export const runSync = (id: string) =>
  send<{ ok: true }>("POST", `/syncs/${encodeURIComponent(id)}/run`);

export const setSyncPassword = (id: string, password: string) =>
  send<{ ok: true }>("PUT", `/syncs/${encodeURIComponent(id)}/password`, { password });

export const finishSync = (id: string) =>
  send<{ ok: true }>("POST", `/syncs/${encodeURIComponent(id)}/finish`);

export type M365State = {
  connected: boolean;
  tenantId?: string;
  users: { login: string; name: string; address: string }[];
  error?: string;
};

export const getM365 = () => send<M365State>("GET", "/syncs/m365");

export const connectM365 = (credentials: {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}) => send<{ ok: true }>("PUT", "/syncs/m365", credentials);
