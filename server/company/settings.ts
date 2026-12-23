/** The Firmenverwaltung's own settings in Kontext's SQLite (Stalwart has no place for them). */
import { eq } from "drizzle-orm";
import { type SentCopy, withSentCopy } from "../../src/lib/sent-copy";
import type { VacationTemplate } from "../../src/lib/vacation-template";
import type { AssistantConnection } from "../ai/connection";
import type { Sealer } from "../crypto";
import type { Db } from "../db";
import * as schema from "../db/schema";
import type { M365Credentials } from "../migration/m365/graph";
import type { SignatureTemplate } from "./signature";

export type CompanySettings = {
  signature: () => Promise<SignatureTemplate | null>;
  saveSignature: (template: SignatureTemplate) => Promise<void>;
  /** The company's Microsoft 365 app for the move; the secret is sealed at rest. */
  m365: () => Promise<M365Credentials | null>;
  saveM365: (credentials: M365Credentials) => Promise<void>;
  /** The Pflichtangaben under every mail sent (legal-footer.ts); empty while there are none. */
  legalFooter: () => Promise<string>;
  saveLegalFooter: (text: string) => Promise<void>;
  /** Abmelden nach Inaktivität in minutes (idle-logout.ts); 0 while it is off. */
  idleLogout: () => Promise<number>;
  saveIdleLogout: (minutes: number) => Promise<void>;
  /** The Vorlagen for the out-of-office reply (vacation-templates.ts); none at first. */
  vacationTemplates: () => Promise<VacationTemplate[]>;
  saveVacationTemplates: (templates: VacationTemplate[]) => Promise<void>;
  /** Where „Als Phishing melden“ sends a mail (phishing-report.ts); empty while there is none. */
  phishingReport: () => Promise<string>;
  savePhishingReport: (address: string) => Promise<void>;
  /** „Gesendete Mails ablegen“ per shared mailbox (sent-copies.ts); only those not the default. */
  sentCopies: () => Promise<Record<string, SentCopy>>;
  saveSentCopy: (accountId: string, copy: SentCopy) => Promise<void>;
  /** The assistant in the chat (assistant.ts): the API it asks; sealed at rest for its key. */
  assistant: () => Promise<AssistantConnection | null>;
  /** null takes the assistant away. */
  saveAssistant: (connection: AssistantConnection | null) => Promise<void>;
  /** Whether the assistant may be used, once it has a connection; on until switched off. */
  assistantEnabled: () => Promise<boolean>;
  saveAssistantEnabled: (enabled: boolean) => Promise<void>;
  /** Whether people may connect agents over MCP (agents.ts); on until switched off. */
  agentsEnabled: () => Promise<boolean>;
  saveAgentsEnabled: (enabled: boolean) => Promise<void>;
};

const SIGNATURE = "signature";
const M365 = "m365";
const LEGAL_FOOTER = "legalFooter";
const IDLE_LOGOUT = "idleLogout";
const VACATION_TEMPLATES = "vacationTemplates";
const PHISHING_REPORT = "phishingReport";
const ASSISTANT = "assistant";
const ASSISTANT_ENABLED = "assistantEnabled";
const AGENTS_ENABLED = "agentsEnabled";
const SENT_COPIES = "sentCopies";

export const createCompanySettings = (db: Db, sealer: Sealer): CompanySettings => {
  const read = async (key: string): Promise<string | null> => {
    const [row] = await db
      .select()
      .from(schema.companySetting)
      .where(eq(schema.companySetting.key, key));
    return row?.value ?? null;
  };
  const write = async (key: string, value: string) => {
    const row = { key, value, updatedAt: new Date() };
    await db
      .insert(schema.companySetting)
      .values(row)
      .onConflictDoUpdate({ target: schema.companySetting.key, set: row });
  };

  const isOn = async (key: string) => (await read(key)) !== "false";

  const sentCopies = async (): Promise<Record<string, SentCopy>> => {
    const value = await read(SENT_COPIES);
    return value ? (JSON.parse(value) as Record<string, SentCopy>) : {};
  };

  return {
    signature: async () => {
      const value = await read(SIGNATURE);
      return value ? (JSON.parse(value) as SignatureTemplate) : null;
    },
    saveSignature: (template) => write(SIGNATURE, JSON.stringify(template)),
    m365: async () => {
      const value = await read(M365);
      return value ? (JSON.parse(await sealer.open(value)) as M365Credentials) : null;
    },
    saveM365: async (credentials) => write(M365, await sealer.seal(JSON.stringify(credentials))),
    legalFooter: async () => (await read(LEGAL_FOOTER)) ?? "",
    saveLegalFooter: (text) => write(LEGAL_FOOTER, text),
    idleLogout: async () => Number(await read(IDLE_LOGOUT)) || 0,
    saveIdleLogout: (minutes) => write(IDLE_LOGOUT, String(minutes)),
    vacationTemplates: async () => {
      const value = await read(VACATION_TEMPLATES);
      return value ? (JSON.parse(value) as VacationTemplate[]) : [];
    },
    saveVacationTemplates: (templates) => write(VACATION_TEMPLATES, JSON.stringify(templates)),
    phishingReport: async () => (await read(PHISHING_REPORT)) ?? "",
    savePhishingReport: (address) => write(PHISHING_REPORT, address),
    sentCopies,
    saveSentCopy: async (accountId, copy) =>
      write(SENT_COPIES, JSON.stringify(withSentCopy(await sentCopies(), accountId, copy))),
    assistant: async () => {
      const value = await read(ASSISTANT);
      if (!value) return null;
      const saved = JSON.parse(await sealer.open(value)) as Partial<AssistantConnection> &
        Pick<AssistantConnection, "model" | "apiKey">;
      // Saved before there was a choice: Claude at Anthropic.
      return { provider: "anthropic", url: "", ...saved };
    },
    saveAssistant: async (setting) =>
      setting
        ? write(ASSISTANT, await sealer.seal(JSON.stringify(setting)))
        : void (await db
            .delete(schema.companySetting)
            .where(eq(schema.companySetting.key, ASSISTANT))),
    assistantEnabled: () => isOn(ASSISTANT_ENABLED),
    saveAssistantEnabled: (enabled) => write(ASSISTANT_ENABLED, String(enabled)),
    agentsEnabled: () => isOn(AGENTS_ENABLED),
    saveAgentsEnabled: (enabled) => write(AGENTS_ENABLED, String(enabled)),
  };
};
