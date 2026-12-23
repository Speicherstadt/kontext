/**
 * What the company allows of AI, for everyone on this server: agents over MCP, the assistant in
 * the chat, the KI-Spamfilter, and the access to a language model the last two share. The
 * environment (server/env.ts) decides first; what it leaves open, the Firmenverwaltung decides
 * (server/company/settings.ts).
 */
import {
  type AiConnection,
  type AiProvider,
  type AssistantConnection,
  defaultModel,
  type ModelChoice,
  sameTarget,
} from "./connection";

/** A setting and whether the environment fixed it, so that the Firmenverwaltung cannot change it. */
export type Governed<T> = { value: T; fixed: boolean };

/** What the Firmenverwaltung saved. */
export type AiSettings = {
  agentsEnabled: () => Promise<boolean>;
  aiConnection: () => Promise<AiConnection | null>;
  /** null while nobody decided. */
  assistantEnabled: () => Promise<boolean | null>;
  assistantModel: () => Promise<ModelChoice | null>;
};

/** What the environment may fix (server/env.ts). */
export type AiEnv = {
  AGENTS_ENABLED?: boolean;
  AI_PROVIDER?: AiProvider;
  AI_URL?: string;
  AI_API_KEY?: string;
  ASSISTANT_ENABLED?: boolean;
  ASSISTANT_MODEL?: string;
  SPAM_AI_ENABLED?: boolean;
  SPAM_AI_MODEL?: string;
};

/** The access the environment sets, as a whole; null when it sets none (checked in env.ts). */
export const connectionOf = (env: AiEnv): AiConnection | null =>
  env.AI_PROVIDER || env.AI_URL || env.AI_API_KEY
    ? {
        provider: env.AI_PROVIDER ?? "anthropic",
        url: env.AI_URL ?? "",
        apiKey: env.AI_API_KEY ?? "",
      }
    : null;

const governed =
  <T>(fromEnv: T | null | undefined, saved: () => Promise<T>) =>
  async (): Promise<Governed<T>> =>
    fromEnv === null || fromEnv === undefined
      ? { value: await saved(), fixed: false }
      : { value: fromEnv, fixed: true };

export const createAiPolicy = (env: AiEnv, settings: AiSettings) => {
  const connection = governed<AiConnection | null>(connectionOf(env), settings.aiConnection);

  /** The model someone chose for the access as it is now; one chosen for another does not count. */
  const model = governed<string | null>(env.ASSISTANT_MODEL, async () => {
    const [{ value: access }, choice] = await Promise.all([
      connection(),
      settings.assistantModel(),
    ]);
    return access && choice && sameTarget(access, choice) ? choice.model : null;
  });

  /** Undecided, the assistant is on once it has a model: an access alone sends nobody's data. */
  const enabled = governed<boolean>(
    env.ASSISTANT_ENABLED,
    async () => (await settings.assistantEnabled()) ?? (await model()).value !== null,
  );

  return {
    /** Whether people may connect agents of their own (server/mcp/). */
    agents: governed(env.AGENTS_ENABLED, settings.agentsEnabled),
    connection,
    /** The assistant in the chat: whether it is wanted, and the model someone chose for it. */
    assistant: { enabled, model },
    /** What the assistant asks now; null while it is off or lacks an access or a model. */
    activeAssistant: async (): Promise<AssistantConnection | null> => {
      const [{ value: access }, wanted, chosen] = await Promise.all([
        connection(),
        enabled(),
        model(),
      ]);
      const name = chosen.value ?? (access && defaultModel(access, "assistant"));
      return access && wanted.value && name ? { ...access, model: name } : null;
    },
    /** The KI-Spamfilter's own settings live in Stalwart (server/company/spam-ai.ts). */
    spamAi: { enabled: env.SPAM_AI_ENABLED ?? null, model: env.SPAM_AI_MODEL ?? null },
  };
};

export type AiPolicy = ReturnType<typeof createAiPolicy>;
