/**
 * Where the assistant in the chat asks: the API it speaks, its address, the model and the key.
 * Saved by the Firmenverwaltung (server/company/assistant.ts) or set for the whole server by the
 * environment (policy.ts). This folder imports nothing of the server: env.ts reads it too.
 */

/** The API's format: Claude's Messages API, or Chat Completions as OpenAI
 * made it (server/assistant/openai.ts). */
export const ASSISTANT_PROVIDERS = ["anthropic", "openai"] as const;
export type AssistantProvider = (typeof ASSISTANT_PROVIDERS)[number];

export type AssistantConnection = {
  provider: AssistantProvider;
  /** A gateway or server of one's own; empty: the provider's own address. */
  url: string;
  model: string;
  /** Empty only for a server of one's own that asks for none (Ollama, vLLM). */
  apiKey: string;
};

/** Only http(s): what the server may be told to ask. */
export const HTTP_URL = /^https?$/;

/** Whether a connection works without a key: a server of one's own in OpenAI's format may. */
export const mayLackKey = ({ provider, url }: Pick<AssistantConnection, "provider" | "url">) =>
  provider === "openai" && url !== "";

const PROVIDER_NAMES: Record<AssistantProvider, string> = {
  anthropic: "Claude (Anthropic)",
  openai: "OpenAI",
};

/** Who gets the questions and what is looked up for them, as people read it under the field. */
export const recipientOf = ({ provider, url }: Pick<AssistantConnection, "provider" | "url">) =>
  url ? new URL(url).hostname : PROVIDER_NAMES[provider];
