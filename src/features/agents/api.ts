/**
 * The calls for one's connected agents to the Kontext server (/api/mcp-keys,
 * server/mcp/routes.ts), and the setup line for Claude Code.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ConnectionInfo } from "../../../server/mcp/connections";

export type { ConnectionInfo };

export type NewKey = { name: string; password: string; code?: string; write: boolean };

export type NewKeyResult = { status: "ok"; key: string; info: ConnectionInfo } | { status: "mfa" };

const send = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/mcp-keys${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};

export const CONNECTIONS_KEY = ["mcp-keys"];

type Agents = { enabled: boolean; connections: ConnectionInfo[] };

const useAgents = <T>(select: (agents: Agents) => T) =>
  useQuery({ queryKey: CONNECTIONS_KEY, queryFn: () => send<Agents>("GET", ""), select });

export const useConnections = () => useAgents(({ connections }) => connections);

/** Whether agents may be connected on this server (server/ai/policy.ts); true until known. */
export const useAgentsAllowed = (): boolean => useAgents(({ enabled }) => enabled).data ?? true;

/** A change to the keys; the list is loaded again afterwards. */
const useKeyChange = <T, R>(change: (value: T) => Promise<R>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY }),
  });
};

export const useCreateKey = () =>
  useKeyChange((key: NewKey) => send<NewKeyResult>("POST", "", key));

export const useRevoke = () =>
  useKeyChange((id: string) => send<{ ok: true }>("DELETE", `/${encodeURIComponent(id)}`));

/** The address agents talk to. */
export const mcpAddress = (origin: string): string => `${origin}/mcp`;

/** Claude Code's command to add Kontext (streamable HTTP with the key as bearer token). */
export const claudeCodeCommand = (origin: string, key: string): string =>
  `claude mcp add --transport http kontext ${mcpAddress(origin)} --header "Authorization: Bearer ${key}"`;
