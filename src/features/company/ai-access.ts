/**
 * The form for the company's access to a language model (server/company/ai-access.ts): what it
 * starts with, when it may be saved and what it sends. Pure.
 */
import type { AiProvider } from "../../../server/ai/connection";
import type { AiAccessInput, AiAccessView } from "../../../server/company/ai-access";

export type { AiAccessInput, AiAccessView, AiProvider };

export type AiAccessForm = { provider: AiProvider; url: string; apiKey: string };

export const initialForm = ({ connection }: AiAccessView): AiAccessForm => ({
  provider: connection?.provider ?? "anthropic",
  url: connection?.url ?? "",
  apiKey: "",
});

/** An address belongs to its provider: the saved one comes back with it. */
export const withProvider = (
  form: AiAccessForm,
  provider: AiProvider,
  { connection }: AiAccessView,
): AiAccessForm => ({
  ...form,
  provider,
  url: connection?.provider === provider ? connection.url : "",
});

/** Whether the access still goes where the saved one does: only then its key stays. */
const sameTarget = (form: AiAccessForm, { connection }: AiAccessView) =>
  connection?.provider === form.provider && connection.url === form.url.trim();

export const keepsKey = (form: AiAccessForm, view: AiAccessView): boolean =>
  Boolean(view.connection?.hasKey) && sameTarget(form, view);

/** Whether something is to be saved, and nothing is missing for it. */
export const canSave = (form: AiAccessForm, view: AiAccessView): boolean => {
  const typed = form.apiKey.trim() !== "";
  const ownServer = form.provider === "openai" && form.url.trim() !== "";
  return typed || (ownServer && !sameTarget(form, view));
};

/** The body of PUT /api/company/ai-access. */
export const requestOf = (form: AiAccessForm): AiAccessInput => {
  const apiKey = form.apiKey.trim();
  return { provider: form.provider, url: form.url.trim(), ...(apiKey ? { apiKey } : {}) };
};
