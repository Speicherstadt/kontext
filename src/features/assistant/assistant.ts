/**
 * The assistant in the chat (server/assistant/): whether the server has one, and asking it. The
 * conversation lives in the app only; the server keeps nothing between questions.
 */
import { useQuery } from "@tanstack/react-query";

export type Turn = { role: "user" | "assistant"; text: string };

/** An answer: the text, what was created ("Entwurf an … liegt …"), whether it was cut short. */
export type Answer = { text: string; done: string[]; incomplete: boolean };

/** Why a question got no answer: asked too often, or the assistant or the server failed. */
export type AskFailure = "too-many" | "failed";

export type Asked = { ok: true; answer: Answer } | { ok: false; failure: AskFailure };

/** The id the chat's URL uses for the assistant, beside the channels' ids. */
export const ASSISTANT_ID = "assistant";

/** Whether there is an assistant, and who gets the questions ("Claude (Anthropic)", a host). */
type Available = { enabled: boolean; recipient: string | null };

const getAvailable = async (): Promise<Available> => {
  const response = await fetch("/api/assistant", { credentials: "same-origin" });
  return response.ok ? response.json() : { enabled: false, recipient: null };
};

const useAvailable = () =>
  useQuery({
    queryKey: ["assistant"],
    queryFn: getAvailable,
    staleTime: 30 * 60_000,
    retry: false,
  }).data;

/** Whether there is an assistant; false until known. */
export const useAssistantEnabled = (): boolean => useAvailable()?.enabled ?? false;

/** Who gets the questions; null until known. */
export const useAssistantRecipient = (): string | null => useAvailable()?.recipient ?? null;

export const askAssistant = async (messages: Turn[]): Promise<Asked> => {
  const response = await fetch("/api/assistant", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages }),
  }).catch(() => null);
  if (!response?.ok) {
    return { ok: false, failure: response?.status === 429 ? "too-many" : "failed" };
  }
  return { ok: true, answer: (await response.json()) as Answer };
};
