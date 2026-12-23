/**
 * The KI-Spamfilter form's rules (server/company/spam-ai.ts): what it starts with, when it may be
 * saved and what it sends. Pure.
 */
import type {
  SpamAiInput,
  SpamAiMode,
  SpamAiProvider,
  SpamAiSource,
  SpamAiView,
} from "../../../server/company/spam-ai";

export type { SpamAiProvider, SpamAiSource, SpamAiView };

export type SpamAiForm = {
  enabled: boolean;
  provider: SpamAiSource;
  model: string;
  url: string;
  apiKey: string;
  mode: SpamAiMode;
};

/** A small, cheap model is enough to sort mail; these are examples to type over. */
export const MODEL_EXAMPLES: Record<SpamAiProvider, string> = {
  anthropic: "claude-haiku-5-5",
  openai: "gpt-5-mini",
  gemini: "gemini-2.5-flash",
  ollama: "llama3.1:8b",
};

export const OLLAMA_URL_EXAMPLE = "http://ollama.intern:11434";

/** The company's access, where there is one, before a provider of the filter's own. */
const startsWith = ({ provider, company }: SpamAiView): SpamAiSource =>
  company.only || (!provider && company.recipient) ? "company" : (provider ?? "anthropic");

/** The model for a provider: what the environment or Stalwart has for it, or one to start with. */
export const modelFor = (provider: SpamAiSource, view: SpamAiView): string => {
  if (view.company.modelFixed) return view.company.modelFixed;
  if (provider === view.provider) return view.model;
  if (provider === "company") return view.company.model;
  return provider === "anthropic" ? MODEL_EXAMPLES.anthropic : "";
};

export const initialForm = (view: SpamAiView): SpamAiForm => {
  const provider = startsWith(view);
  return {
    enabled: view.company.enabledFixed ?? view.enabled,
    provider,
    model: modelFor(provider, view),
    url: view.url,
    apiKey: "",
    mode: view.mode,
  };
};

/** Whether the filter's own key in Stalwart would stay: same provider, one saved. */
export const keepsKey = (form: SpamAiForm, view: SpamAiView) =>
  view.hasKey && view.provider === form.provider;

/** What is still missing before saving makes sense; null when nothing. */
export const missing = (
  form: SpamAiForm,
  view: SpamAiView,
): "model" | "url" | "key" | "access" | null => {
  if (!form.enabled) return null;
  if (form.provider === "company" && !view.company.recipient) return "access";
  if (!form.model.trim()) return "model";
  if (form.provider === "company") return null;
  if (form.provider === "ollama") return form.url.trim() ? null : "url";
  return form.apiKey.trim() || keepsKey(form, view) ? null : "key";
};

/** The body of PUT /api/company/spam-ai. */
export const requestOf = (form: SpamAiForm): SpamAiInput => {
  if (!form.enabled) return { enabled: false };
  const { provider, mode } = form;
  const ownKey = provider === "company" || provider === "ollama" ? "" : form.apiKey.trim();
  return {
    enabled: true,
    provider,
    model: form.model.trim(),
    url: provider === "ollama" ? form.url.trim() : "",
    mode,
    ...(ownKey ? { apiKey: ownKey } : {}),
  };
};
