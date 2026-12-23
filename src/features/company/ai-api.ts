/**
 * AI in the Firmenverwaltung: the calls (server/company/ai-access.ts, assistant.ts, spam-ai.ts,
 * agents.ts) and what else on the page and in the app changes with one of them.
 */
import { type QueryKey, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { CONNECTIONS_KEY } from "@/features/agents/api";
import type { AgentsView } from "../../../server/company/agents";
import type { AiAccessInput, AiAccessView } from "../../../server/company/ai-access";
import type { AssistantInput, AssistantView } from "../../../server/company/assistant";
import type { SpamAiInput, SpamAiView } from "../../../server/company/spam-ai";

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

const ACCESS = ["company", "ai-access"];
const ASSISTANT = ["company", "assistant"];
const SPAM_AI = ["company", "spam-ai"];
const AGENTS = ["company", "agents"];
/** The chat asks whether there is an assistant (features/assistant/assistant.ts). */
const CHAT_ASSISTANT = ["assistant"];

/** What a part asks, and what is to be asked anew after a change to it. */
type Part<T> = { queryKey: QueryKey; queryFn: () => Promise<T>; follow: QueryKey[] };

export const aiAccess: Part<AiAccessView> = {
  queryKey: ACCESS,
  queryFn: () => call("GET", "/ai-access"),
  follow: [ASSISTANT, SPAM_AI, CHAT_ASSISTANT],
};
export const assistant: Part<AssistantView> = {
  queryKey: ASSISTANT,
  queryFn: () => call("GET", "/assistant"),
  follow: [CHAT_ASSISTANT],
};
export const spamAi: Part<SpamAiView> = {
  queryKey: SPAM_AI,
  queryFn: () => call("GET", "/spam-ai"),
  follow: [],
};
export const agents: Part<AgentsView> = {
  queryKey: AGENTS,
  queryFn: () => call("GET", "/agents"),
  // The own settings show or hide "KI-Agenten" at once.
  follow: [CONNECTIONS_KEY],
};

export const saveAiAccess = (input: AiAccessInput) =>
  call<AiAccessView>("PUT", "/ai-access", input);
export const removeAiAccess = () => call<AiAccessView>("DELETE", "/ai-access");
export const saveAssistant = (input: AssistantInput) =>
  call<AssistantView>("PUT", "/assistant", input);
export const saveSpamAi = (input: SpamAiInput) => call<SpamAiView>("PUT", "/spam-ai", input);
export const removeSpamAi = () => call<SpamAiView>("DELETE", "/spam-ai");
export const allowAgents = (enabled: boolean) => call<AgentsView>("PUT", "/agents", { enabled });

/** A change to one part: its card shows the answer at once, a toast says what is true now. */
export const useAiChange = <T, V>(
  { queryKey, follow }: Part<T>,
  change: (value: V) => Promise<T>,
  message: (next: T) => string,
) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      for (const key of follow) void queryClient.invalidateQueries({ queryKey: key });
      toast.show(message(next));
    },
    onError: useErrorToast(),
  });
};
