/**
 * Die Texte zum Protokoll: Der Server speichert nur, welche Handlung es war und worum es ging
 * (server/company/audit-actions.ts); hier steht, wie das in der Sprache der lesenden Person heißt.
 */
import { retentionText } from "@/lib/chat-threads";
import { toCsv } from "@/lib/csv";
import { csvDate, readingDate } from "@/lib/format";
import { CSV_SEPARATOR } from "@/lib/locale";
import type { SentCopy } from "@/lib/sent-copy";
import { m } from "@/paraglide/messages";
import type {
  AuditAction,
  AuditArea,
  AuditDetail,
  AuditEntry,
  AuditField,
  AuditParty,
} from "../../../server/company/audit-actions";
import { PROVIDERS } from "../../../server/migration/providers";
import { appColorText } from "./app-identity";
import { openDeadlineText } from "./open-deadline-field";

export const AREA_TEXT: Record<AuditArea, () => string> = {
  people: m.company_employees,
  access: m.audit_area_access,
  mailboxes: m.company_mailboxes,
  resources: m.company_resources,
  security: m.audit_area_security,
  settings: m.audit_area_settings,
  data: m.audit_area_data,
  phone: m.phone_settings,
  migration: m.company_migration,
};

export const ACTION_TEXT: Record<AuditAction, () => string> = {
  "people.create": m.audit_people_create,
  "people.change": m.audit_people_change,
  "people.offboard": m.audit_people_offboard,
  "people.delete": m.audit_people_delete,
  "people.restore": m.audit_people_restore,
  "people.vacation": m.audit_people_vacation,
  "people.rules": m.audit_people_rules,
  "people.rulesApplied": m.audit_people_rules_applied,
  "people.availability": m.audit_people_availability,
  "access.password": m.audit_access_password,
  "access.twoFactor": m.audit_access_two_factor,
  "access.secondStepSetup": m.audit_access_second_step_setup,
  "access.appPassword": m.audit_access_app_password,
  "access.lock": m.audit_access_lock,
  "access.unlock": m.audit_access_unlock,
  "mailboxes.create": m.audit_mailboxes_create,
  "mailboxes.change": m.audit_mailboxes_change,
  "mailboxes.restore": m.audit_mailboxes_restore,
  "mailboxes.rules": m.audit_mailboxes_rules,
  "mailboxes.rulesApplied": m.audit_mailboxes_rules_applied,
  "resources.create": m.audit_resources_create,
  "resources.change": m.audit_resources_change,
  "resources.delete": m.audit_resources_delete,
  "security.gateway": m.audit_security_gateway,
  "security.gatewayKeyAdd": m.audit_security_gateway_key_add,
  "security.gatewayKeyRemove": m.audit_security_gateway_key_remove,
  "security.exchange": m.audit_security_exchange,
  "security.calendarLinks": m.audit_security_calendar_links,
  "security.phishing": m.audit_security_phishing,
  "security.spamAi": m.audit_security_spam_ai,
  "security.spamAiRemove": m.audit_security_spam_ai_remove,
  "security.externalHint": m.audit_security_external_hint,
  "security.trustedDomains": m.audit_security_trusted_domains,
  "security.trustedDomainAdd": m.audit_security_trusted_domain_add,
  "security.senderLogos": m.audit_security_sender_logos,
  "security.smimeAdd": m.audit_security_smime_add,
  "security.smimeRemove": m.audit_security_smime_remove,
  "security.idleLogout": m.audit_security_idle_logout,
  "security.secondStep": m.audit_security_second_step,
  "security.sso": m.audit_security_sso,
  "security.ssoRemove": m.audit_security_sso_remove,
  "security.ssoDomains": m.audit_security_sso_domains,
  "security.scimToken": m.audit_security_scim_token,
  "security.scimTokenRemove": m.audit_security_scim_token_remove,
  "settings.signature": m.audit_settings_signature,
  "settings.legalFooter": m.audit_settings_legal_footer,
  "settings.vacationTemplates": m.audit_settings_vacation_templates,
  "settings.assistant": m.audit_settings_assistant,
  "settings.assistantRemove": m.audit_settings_assistant_remove,
  "settings.logo": m.audit_settings_logo,
  "settings.app": m.audit_settings_app,
  "data.backupSettings": m.audit_data_backup_settings,
  "data.backupRun": m.audit_data_backup_run,
  "data.itemsRestore": m.audit_data_items_restore,
  "data.itemsDestroy": m.audit_data_items_destroy,
  "data.itemsRetention": m.audit_data_items_retention,
  "data.accountsRetention": m.audit_data_accounts_retention,
  "data.chatRetention": m.audit_data_chat_retention,
  "data.auditRetention": m.audit_data_audit_retention,
  "phone.line": m.audit_phone_line,
  "phone.lines": m.audit_phone_lines,
  "phone.ring": m.audit_phone_ring,
  "phone.callbacks": m.audit_phone_callbacks,
  "phone.desks": m.audit_phone_desks,
  "phone.menu": m.audit_phone_menu,
  "phone.recording": m.audit_phone_recording,
  "phone.fax": m.audit_phone_fax,
  "phone.door": m.audit_phone_door,
  "phone.blocked": m.audit_phone_blocked,
  "phone.mailbox": m.audit_phone_mailbox,
  "phone.hours": m.audit_phone_hours,
  "phone.boxAdd": m.audit_phone_box_add,
  "phone.boxRemove": m.audit_phone_box_remove,
  "phone.soundAdd": m.audit_phone_sound_add,
  "phone.soundRemove": m.audit_phone_sound_remove,
  "migration.file": m.audit_migration_file,
  "migration.fileRetry": m.audit_migration_file_retry,
  "migration.sync": m.audit_migration_sync,
  "migration.syncRun": m.audit_migration_sync_run,
  "migration.syncPassword": m.audit_migration_sync_password,
  "migration.syncFinish": m.audit_migration_sync_finish,
  "migration.m365": m.audit_migration_m365,
};

const SENT_COPY: Record<SentCopy, () => string> = {
  group: m.company_sent_copy_group,
  both: m.company_sent_copy_both,
  sender: m.company_sent_copy_sender,
};

/** Was für sich steht: an oder aus, da oder weg. */
const FLAG: Partial<Record<AuditField, { on: () => string; off?: () => string }>> = {
  partly: { on: m.audit_field_partly },
  unchanged: { on: m.audit_field_unchanged },
  enabled: { on: m.audit_field_on, off: m.audit_field_off },
  stored: { on: m.audit_field_stored, off: m.audit_field_cleared },
  credentials: { on: m.audit_field_credentials },
  admin: { on: m.audit_field_admin, off: m.audit_field_admin_off },
  reply: { on: m.audit_field_reply, off: m.audit_field_no_reply },
  applied: { on: m.audit_field_applied },
  unlimited: { on: m.audit_field_unlimited },
};

/** Was einen Wert hat, mit seiner Bezeichnung. */
const LABEL: Partial<Record<AuditField, () => string>> = {
  name: m.audit_field_name,
  aliasesAdded: m.audit_field_aliases_added,
  aliasesRemoved: m.audit_field_aliases_removed,
  mailboxesAdded: m.audit_field_mailboxes_added,
  mailboxesRemoved: m.audit_field_mailboxes_removed,
  accessFull: m.company_access_full,
  accessRead: m.company_access_read,
  accessNone: m.audit_field_access_none,
  sentCopy: m.company_sent_copy,
  openDeadline: m.company_open_deadline,
  managers: m.audit_field_managers,
  handover: m.audit_field_handover,
  forward: m.audit_field_forward,
  count: m.audit_field_count,
  days: m.audit_field_days,
  removed: m.audit_field_removed,
  minutes: m.audit_field_minutes,
  time: m.audit_field_time,
  date: m.audit_field_date,
  secondStep: m.audit_field_second_step,
  color: m.audit_field_color,
  provider: m.audit_field_provider,
  model: m.audit_field_model,
  address: m.audit_field_address,
  domains: m.audit_field_domains,
  ssoDomains: m.audit_field_sso_domains,
  scimDomains: m.audit_field_scim_domains,
  people: m.audit_field_people,
  source: m.audit_field_source,
};

const valueText = ({ field, value }: AuditDetail): string => {
  if (Array.isArray(value)) return value.join(", ");
  if (field === "days") return value ? retentionText(Number(value)) : m.audit_field_off();
  if (field === "sentCopy") return SENT_COPY[value as SentCopy]?.() ?? String(value);
  if (field === "openDeadline") return openDeadlineText(Number(value));
  if (field === "color") return appColorText(String(value));
  if (field === "date") return readingDate(String(value));
  if (field === "secondStep")
    return value === "code" ? m.company_second_step_code() : m.company_second_step_passkey();
  if (field === "provider") return PROVIDERS.find(({ id }) => id === value)?.name ?? String(value);
  return String(value);
};

export const detailText = (detail: AuditDetail): string => {
  const flag = FLAG[detail.field];
  if (flag) return (detail.value ? flag.on : (flag.off ?? flag.on))();
  const label = LABEL[detail.field]?.() ?? detail.field;
  return m.audit_detail({ label, value: valueText(detail) });
};

/** Eine Handlung aus einer neueren Version zeigt ihren Namen, statt die Liste zu verhindern. */
export const actionText = (action: AuditAction): string => ACTION_TEXT[action]?.() ?? action;

/** Der Name eines Kontos; ohne einen seine Adresse. */
export const partyText = ({ name, email, id }: AuditParty): string => name || email || id;

const HEAD = [
  m.audit_column_time,
  m.audit_column_name,
  m.audit_column_email,
  m.audit_column_action,
  m.audit_column_targets,
  m.audit_column_target_emails,
  m.audit_column_details,
];

/** Das Protokoll als Tabelle, in der Sprache der App. */
export const auditCsv = (entries: AuditEntry[]): string =>
  toCsv(
    [
      HEAD.map((title) => title()),
      ...entries.map(({ at, actor, action, targets, details }) => [
        csvDate(at),
        partyText(actor),
        actor.email,
        actionText(action),
        targets.map(partyText).join(", "),
        targets.map(({ email }) => email).join(", "),
        details.map(detailText).join("; "),
      ]),
    ],
    CSV_SEPARATOR,
  );
