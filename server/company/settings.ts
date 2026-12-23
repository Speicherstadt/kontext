/** The Firmenverwaltung's own settings in Kontext's SQLite (Stalwart has no place for them). */
import { eq } from "drizzle-orm";
import { type SentCopy, withSentCopy } from "../../src/lib/sent-copy";
import type { VacationTemplate } from "../../src/lib/vacation-template";
import type { AiConnection, ModelChoice } from "../ai/connection";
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
  /** The access to a language model (ai-access.ts), sealed at rest for its key. */
  aiConnection: () => Promise<AiConnection | null>;
  /** null takes it away, with what was chosen for the assistant. */
  saveAiConnection: (connection: AiConnection | null) => Promise<void>;
  /** The assistant's model, and the target it was chosen for (assistant.ts). */
  assistantModel: () => Promise<ModelChoice | null>;
  saveAssistantModel: (choice: ModelChoice) => Promise<void>;
  /** Whether the assistant may be used; null while nobody decided. */
  assistantEnabled: () => Promise<boolean | null>;
  saveAssistantEnabled: (enabled: boolean) => Promise<void>;
  /** The access Stalwart got a copy of for the KI-Spamfilter (spam-ai.ts); null: one of its own. */
  spamAiAccess: () => Promise<AiConnection | null>;
  saveSpamAiAccess: (connection: AiConnection | null) => Promise<void>;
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
/** Named after the assistant, which had the access to itself at first. */
const AI_CONNECTION = "assistant";
const ASSISTANT_MODEL = "assistantModel";
const ASSISTANT_ENABLED = "assistantEnabled";
const SPAM_AI_ACCESS = "spamAiAccess";
const AGENTS_ENABLED = "agentsEnabled";
const SENT_COPIES = "sentCopies";

type Rows = {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

type SavedConnection = Partial<AiConnection> & { apiKey: string; model?: string };

/** What the Firmenverwaltung decides about AI (server/ai/policy.ts). */
export const createAiSettings = ({ read, write, remove }: Rows, sealer: Sealer) => {
  const open = async <T>(key: string): Promise<T | null> => {
    const value = await read(key);
    return value ? (JSON.parse(await sealer.open(value)) as T) : null;
  };
  const seal = async (key: string, value: unknown) =>
    write(key, await sealer.seal(JSON.stringify(value)));

  /** Saved before there was a choice: Claude at Anthropic. */
  const targetOf = ({ provider = "anthropic", url = "" }: SavedConnection) => ({ provider, url });

  const assistantModel = async (): Promise<ModelChoice | null> => {
    const chosen = await read(ASSISTANT_MODEL);
    if (chosen) return JSON.parse(chosen) as ModelChoice;
    // At first the model was saved with the key.
    const saved = await open<SavedConnection>(AI_CONNECTION);
    return saved?.model ? { ...targetOf(saved), model: saved.model } : null;
  };
  const saveAssistantModel = (choice: ModelChoice) =>
    write(ASSISTANT_MODEL, JSON.stringify(choice));

  return {
    aiConnection: async (): Promise<AiConnection | null> => {
      const saved = await open<SavedConnection>(AI_CONNECTION);
      return saved ? { ...targetOf(saved), apiKey: saved.apiKey } : null;
    },
    saveAiConnection: async (connection: AiConnection | null) => {
      if (!connection) {
        await Promise.all([AI_CONNECTION, ASSISTANT_MODEL, ASSISTANT_ENABLED].map(remove));
        return;
      }
      const choice = await assistantModel();
      if (choice) await saveAssistantModel(choice);
      await seal(AI_CONNECTION, connection);
    },
    assistantModel,
    saveAssistantModel,
    assistantEnabled: async () => {
      const value = await read(ASSISTANT_ENABLED);
      return value === null ? null : value === "true";
    },
    saveAssistantEnabled: (enabled: boolean) => write(ASSISTANT_ENABLED, String(enabled)),
    spamAiAccess: () => open<AiConnection>(SPAM_AI_ACCESS),
    saveSpamAiAccess: (connection: AiConnection | null) =>
      connection ? seal(SPAM_AI_ACCESS, connection) : remove(SPAM_AI_ACCESS),
    agentsEnabled: async () => (await read(AGENTS_ENABLED)) !== "false",
    saveAgentsEnabled: (enabled: boolean) => write(AGENTS_ENABLED, String(enabled)),
  };
};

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

  const remove = async (key: string) => {
    await db.delete(schema.companySetting).where(eq(schema.companySetting.key, key));
  };

  const sentCopies = async (): Promise<Record<string, SentCopy>> => {
    const value = await read(SENT_COPIES);
    return value ? (JSON.parse(value) as Record<string, SentCopy>) : {};
  };

  const ai = createAiSettings({ read, write, remove }, sealer);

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
    ...ai,
  };
};
