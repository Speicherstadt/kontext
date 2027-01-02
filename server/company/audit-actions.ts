/**
 * Was im Protokoll der Firmenverwaltung stehen kann (audit.ts): die Handlungen, nach Art geordnet, und die
 * Einzelheiten dazu. Server und App teilen sich die Liste; die Texte dazu hat die App
 * (src/features/company/audit-text.ts), damit ein Eintrag in der Sprache der lesenden Person erscheint.
 */

/** Je Art (der Filter der Liste) ihre Handlungen; gespeichert wird „art.handlung“. */
const ACTIONS = {
  people: [
    "create",
    "change",
    "offboard",
    "delete",
    "restore",
    "vacation",
    "rules",
    "rulesApplied",
    "availability",
  ],
  access: ["password", "twoFactor", "secondStepSetup", "appPassword", "lock", "unlock"],
  mailboxes: ["create", "change", "restore", "rules", "rulesApplied"],
  resources: ["create", "change", "delete"],
  security: [
    "gateway",
    "gatewayKeyAdd",
    "gatewayKeyRemove",
    "exchange",
    "calendarLinks",
    "phishing",
    "spamAi",
    "spamAiRemove",
    "externalHint",
    "trustedDomains",
    "trustedDomainAdd",
    "senderLogos",
    "smimeAdd",
    "smimeRemove",
    "idleLogout",
    "secondStep",
    "sso",
    "ssoRemove",
    "ssoDomains",
    "scimToken",
    "scimTokenRemove",
  ],
  settings: [
    "signature",
    "legalFooter",
    "vacationTemplates",
    "assistant",
    "assistantRemove",
    "logo",
    "app",
  ],
  data: [
    "backupSettings",
    "backupRun",
    "itemsRestore",
    "itemsDestroy",
    "itemsRetention",
    "accountsRetention",
    "chatRetention",
    "auditRetention",
  ],
  phone: [
    "line",
    "lines",
    "ring",
    "callbacks",
    "desks",
    "menu",
    "recording",
    "fax",
    "door",
    "blocked",
    "mailbox",
    "hours",
    "boxAdd",
    "boxRemove",
    "soundAdd",
    "soundRemove",
  ],
  migration: ["file", "fileRetry", "sync", "syncRun", "syncPassword", "syncFinish", "m365"],
} as const;

export type AuditArea = keyof typeof ACTIONS;
export type AuditAction = {
  [Area in AuditArea]: `${Area}.${(typeof ACTIONS)[Area][number]}`;
}[AuditArea];

export const AUDIT_AREAS = Object.keys(ACTIONS) as [AuditArea, ...AuditArea[]];
export const AUDIT_ACTIONS = AUDIT_AREAS.flatMap((area) =>
  ACTIONS[area].map((name) => `${area}.${name}`),
) as AuditAction[];

/** Worum es bei einer Einzelheit geht. Nie dabei: Passwörter, Codes, Schlüssel, Token, Texte. */
export type AuditField =
  | "partly"
  | "unchanged"
  | "enabled"
  | "stored"
  | "credentials"
  | "admin"
  | "name"
  | "aliasesAdded"
  | "aliasesRemoved"
  | "mailboxesAdded"
  | "mailboxesRemoved"
  | "accessFull"
  | "accessRead"
  | "accessNone"
  | "sentCopy"
  | "openDeadline"
  | "managers"
  | "handover"
  | "forward"
  | "reply"
  | "applied"
  | "count"
  | "days"
  | "unlimited"
  | "removed"
  | "minutes"
  | "time"
  | "date"
  | "secondStep"
  | "color"
  | "provider"
  | "model"
  | "address"
  | "domains"
  | "ssoDomains"
  | "scimDomains"
  | "people"
  | "source";

export type AuditDetail = { field: AuditField; value: string | number | boolean | string[] };

/** Ein Konto, wie es beim Eintrag hieß: bleibt lesbar, auch wenn es das Konto nicht mehr gibt. */
export type AuditParty = { id: string; name: string; email: string };

export type NewAuditEntry = {
  actor: AuditParty;
  action: AuditAction;
  /** An wem: zuerst das geänderte Konto, dann die anderen, die es betrifft (wer Zugriff bekam). */
  targets: AuditParty[];
  details: AuditDetail[];
};

export type AuditEntry = NewAuditEntry & { id: number; at: string };

/** Eine Seite, die neuesten zuerst; `next` ist die Stelle, an der die nächste beginnt. */
export type AuditPage = { entries: AuditEntry[]; next: number | null };

export type AuditFilter = { person?: string; area?: AuditArea };

/** Zur Wahl stehende Aufbewahrung in Tagen: nie unbegrenzt, es sind Daten über Personen. */
export const AUDIT_DAYS = [90, 180, 365, 730, 1095, 1825, 3650] as const;
export const AUDIT_DEFAULT_DAYS = 365;

/** So viele Einträge liefert eine Seite höchstens. */
export const AUDIT_PAGE_MAX = 500;
