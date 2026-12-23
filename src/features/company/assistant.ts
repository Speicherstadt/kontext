/**
 * The form for the assistant in the chat (server/company/assistant.ts): what it starts with, when
 * it may be saved and what it sends. Pure, apart from the calls at the end.
 */
import type { AssistantProvider } from "../../../server/ai/connection";
import type { AssistantInput, AssistantView } from "../../../server/company/assistant";

export type { AssistantProvider, AssistantView };

export type AssistantForm = {
  provider: AssistantProvider;
  url: string;
  model: string;
  apiKey: string;
};

/** Good answers at a moderate price; the others are in assistant-section.tsx. */
export const DEFAULT_CLAUDE = "claude-sonnet-5-5";

export const initialForm = ({ connection }: AssistantView): AssistantForm => ({
  provider: connection?.provider ?? "anthropic",
  url: connection?.url ?? "",
  model: connection?.model ?? DEFAULT_CLAUDE,
  apiKey: "",
});

/** At Anthropic itself the model is picked from a list; elsewhere it is typed in. */
export const picksModel = ({ provider, url }: Pick<AssistantForm, "provider" | "url">) =>
  provider === "anthropic" && url.trim() === "";

/** Another API knows other models: the saved one comes back with its provider. */
export const withProvider = (
  form: AssistantForm,
  provider: AssistantProvider,
  view: AssistantView,
): AssistantForm =>
  provider === view.connection?.provider
    ? { ...initialForm(view), apiKey: form.apiKey }
    : { ...form, provider, url: "", model: provider === "anthropic" ? DEFAULT_CLAUDE : "" };

/** Whether the saved key would stay: only with the same provider and address. */
export const keepsKey = (form: AssistantForm, { connection }: AssistantView): boolean =>
  Boolean(connection?.hasKey) &&
  connection?.provider === form.provider &&
  connection.url === form.url.trim();

/** What is still missing before saving makes sense; null when nothing. */
export const missing = (form: AssistantForm, view: AssistantView): "model" | "key" | null => {
  if (!form.model.trim()) return "model";
  const ownServer = form.provider === "openai" && form.url.trim() !== "";
  return form.apiKey.trim() || keepsKey(form, view) || ownServer ? null : "key";
};

/** The body of PUT /api/company/assistant. */
export const requestOf = (form: AssistantForm): AssistantInput => {
  const apiKey = form.apiKey.trim();
  return {
    provider: form.provider,
    url: form.url.trim(),
    model: form.model.trim(),
    ...(apiKey ? { apiKey } : {}),
  };
};

export const hasChanged = (form: AssistantForm, view: AssistantView): boolean =>
  view.connection === null ||
  JSON.stringify(requestOf(form)) !== JSON.stringify(requestOf(initialForm(view)));
