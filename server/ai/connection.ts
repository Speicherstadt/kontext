/**
 * The company's access to a language model, one for everyone: the API it speaks, its address and
 * the key. The assistant in the chat and the KI-Spamfilter ask it, each with a model of its own.
 * Saved by the Firmenverwaltung (server/company/ai-access.ts) or set for the whole server by the
 * environment (policy.ts). This folder imports nothing of the server: env.ts reads it too.
 */

/** The API's format: Claude's Messages API, or Chat Completions as OpenAI
 * made it (server/assistant/openai.ts). */
export const AI_PROVIDERS = ["anthropic", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** Where the questions go. */
export type AiTarget = {
  provider: AiProvider;
  /** A gateway or server of one's own; empty: the provider's own address. */
  url: string;
};

export type AiConnection = AiTarget & {
  /** Empty only for a server of one's own that asks for none (Ollama, vLLM). */
  apiKey: string;
};

/** A model as it is called at one target; elsewhere the name means nothing. */
export type ModelChoice = AiTarget & { model: string };

/** What the assistant asks (server/assistant/). */
export type AssistantConnection = AiConnection & { model: string };

/** Only http(s): what the server may be told to ask. */
export const HTTP_URL = /^https?$/;

export const sameTarget = (a: AiTarget, b: AiTarget) =>
  a.provider === b.provider && a.url === b.url;

/** Claude at Anthropic itself, where the names of the models are known. */
export const isClaudeItself = ({ provider, url }: AiTarget) =>
  provider === "anthropic" && url === "";

/** Whether an access works without a key: a server of one's own in OpenAI's format may. */
export const mayLackKey = ({ provider, url }: AiTarget) => provider === "openai" && url !== "";

/** Good answers at a moderate price for the assistant; to sort mail a small model is enough. */
const CLAUDE_DEFAULTS = { assistant: "claude-sonnet-5-5", spamAi: "claude-haiku-5-5" };

/** The model while nobody chose one; none where the names are not known. */
export const defaultModel = (target: AiTarget, use: keyof typeof CLAUDE_DEFAULTS): string | null =>
  isClaudeItself(target) ? CLAUDE_DEFAULTS[use] : null;

const PROVIDER_NAMES: Record<AiProvider, string> = {
  anthropic: "Claude (Anthropic)",
  openai: "OpenAI",
};

/** Who gets the questions and what is looked up for them, as people read it. */
export const recipientOf = ({ provider, url }: AiTarget) =>
  url ? new URL(url).hostname : PROVIDER_NAMES[provider];
