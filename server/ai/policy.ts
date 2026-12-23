/**
 * What the company allows of AI, for everyone on this server: agents over MCP, the assistant in
 * the chat, and the API the assistant asks. The environment (server/env.ts) decides first; what
 * it leaves open, the Firmenverwaltung decides (server/company/settings.ts).
 */
import type { AssistantConnection, AssistantProvider } from "./connection";

/** A setting and whether the environment fixed it, so that the Firmenverwaltung cannot change it. */
export type Governed<T> = { value: T; fixed: boolean };

/** What the Firmenverwaltung saved. */
export type AiSettings = {
  agentsEnabled: () => Promise<boolean>;
  assistantEnabled: () => Promise<boolean>;
  assistant: () => Promise<AssistantConnection | null>;
};

/** What the environment may fix (server/env.ts). */
export type AiEnv = {
  AGENTS_ENABLED?: boolean;
  ASSISTANT_ENABLED?: boolean;
  ASSISTANT_PROVIDER?: AssistantProvider;
  ASSISTANT_URL?: string;
  ASSISTANT_MODEL?: string;
  ASSISTANT_API_KEY?: string;
};

/** The connection the environment sets, as a whole; null when it sets none (checked in env.ts). */
export const connectionOf = (env: AiEnv): AssistantConnection | null =>
  env.ASSISTANT_MODEL
    ? {
        provider: env.ASSISTANT_PROVIDER ?? "anthropic",
        url: env.ASSISTANT_URL ?? "",
        model: env.ASSISTANT_MODEL,
        apiKey: env.ASSISTANT_API_KEY ?? "",
      }
    : null;

const governed =
  <T>(fromEnv: T | null | undefined, saved: () => Promise<T>) =>
  async (): Promise<Governed<T>> =>
    fromEnv === null || fromEnv === undefined
      ? { value: await saved(), fixed: false }
      : { value: fromEnv, fixed: true };

export const createAiPolicy = (env: AiEnv, settings: AiSettings) => {
  /** Whether people may connect agents of their own (server/mcp/). */
  const agents = governed(env.AGENTS_ENABLED, settings.agentsEnabled);
  const assistant = governed(env.ASSISTANT_ENABLED, settings.assistantEnabled);
  const connection = governed<AssistantConnection | null>(connectionOf(env), settings.assistant);
  return {
    agents,
    /** Whether the assistant may be used, once it has a connection. */
    assistant,
    connection,
    /** The connection to ask now; null while the assistant is off or has none. */
    activeConnection: async (): Promise<AssistantConnection | null> =>
      (await assistant()).value ? (await connection()).value : null,
  };
};

export type AiPolicy = ReturnType<typeof createAiPolicy>;
