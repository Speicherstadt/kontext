/** The calls for AI in the Firmenverwaltung (server/company/agents.ts, assistant.ts). */
import type { AgentsView } from "../../../server/company/agents";
import type { AssistantInput, AssistantView } from "../../../server/company/assistant";

const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/company${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(answer.error ?? String(response.status));
  return answer;
};

export const getAgents = () => call<AgentsView>("GET", "/agents");
export const allowAgents = (enabled: boolean) => call<AgentsView>("PUT", "/agents", { enabled });

export const getAssistant = () => call<AssistantView>("GET", "/assistant");
export const saveAssistant = (input: AssistantInput) =>
  call<AssistantView>("PUT", "/assistant", input);
export const removeAssistant = () => call<AssistantView>("DELETE", "/assistant");
export const allowAssistant = (enabled: boolean) =>
  call<AssistantView>("PUT", "/assistant/enabled", { enabled });
