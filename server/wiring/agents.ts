/**
 * Agents over MCP, with connections of their own (they reach what their owner may reach), and the
 * assistant in the chat: Claude with the same tools, as the signed-in person.
 */

import type { Hono } from "hono";
import { version as packageVersion } from "../../package.json";
import { type AiPolicy, createAiPolicy } from "../ai/policy";
import { configFrom, createAssistantRoutes } from "../assistant/routes";
import { withClientIp } from "../client-ip";
import { createCompanySettings } from "../company/settings";
import { createSealer } from "../crypto";
import { endGrant } from "../end-grant";
import type { Env } from "../env";
import { createAttempts } from "../mcp/attempts";
import { type Connections, createConnections, endAllConnections } from "../mcp/connections";
import { createOAuthCaller, createRevokeClient, jwtVerifier } from "../mcp/oauth";
import { createConsentRoutes } from "../mcp/oauth-routes";
import {
  AGENTS_OFF,
  createMcpEndpoint,
  createMcpKeyRoutes,
  createToolContext,
  type McpDeps,
} from "../mcp/routes";
import { taskApiOf } from "../mcp/writer";
import { loginAtStalwart } from "../stalwart";
import { createTaskRoutes } from "../tasks/routes";
import type { SignIn } from "./sign-in";
import type { TaskNotices } from "./tasks";

/** What one person's assistant may do per minute: questions cost money, changes are guarded. */
const ASSISTANT_QUESTIONS_PER_MINUTE = 10;
const ASSISTANT_CHANGES_PER_MINUTE = 20;

/** The agent's consent goes to the sign-in provider as a request of its own, which it continues. */
const consentAt = (env: Env, auth: SignIn["auth"]) => async (body: unknown, headers: Headers) => {
  const response = await auth.handler(
    new Request(`${env.BETTER_AUTH_URL}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: {
        cookie: headers.get("cookie") ?? "",
        origin: new URL(env.BETTER_AUTH_URL).origin,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
  if (!response.ok) throw new Error(`Zustimmung: ${response.status}`);
  return (await response.json()) as { url: string };
};

export type AiAccess = {
  /** What the environment and the Firmenverwaltung allow of AI (server/ai/policy.ts). */
  policy: AiPolicy;
  connections: Connections;
  revokeClient: ReturnType<typeof createRevokeClient>;
  /** Ends every agent's connection, with its consent and tokens. */
  endAgents: () => Promise<void>;
};

/** What the agents and the Firmenverwaltung share, which switches them off. */
export const createAiAccess = async (env: Env, { db, grants }: SignIn): Promise<AiAccess> => {
  const settings = createCompanySettings(
    db,
    await createSealer(env.BETTER_AUTH_SECRET, "mail-sync"),
  );
  const end = (sessionId: string) => endGrant(grants, sessionId);
  const connections = createConnections(db, undefined, end);
  const revokeClient = createRevokeClient(db);
  return {
    policy: createAiPolicy(env, settings),
    connections,
    revokeClient,
    endAgents: async () => {
      const ended = await endAllConnections(db, end);
      await Promise.all(
        ended.map(({ userId, clientId }) => (clientId ? revokeClient(userId, clientId) : null)),
      );
    },
  };
};

/**
 * Switched off in the environment while the server was down, or stopped in the middle of ending
 * them: the connections end at the start. Nobody waits for it, /mcp refuses them already.
 */
const endAgentsWhenOff = async ({ policy, endAgents }: AiAccess) => {
  if (!(await policy.agents()).value) await endAgents();
};

export const mountAgents = async (
  app: Hono,
  {
    env,
    signIn,
    taskNotices,
    ai,
  }: { env: Env; signIn: SignIn; taskNotices: TaskNotices; ai: AiAccess },
): Promise<McpDeps> => {
  const { auth, grants } = signIn;
  const { policy, connections, revokeClient } = ai;
  const allowed = async () => (await policy.agents()).value;
  void endAgentsWhenOff(ai).catch((error: Error) =>
    console.warn(`KI-Agenten trennen: ${error.message}`),
  );
  const oauthCaller = createOAuthCaller({
    connections,
    revokeClient,
    // The server's own signing keys, read on the inside rather than through the public address.
    verify: jwtVerifier(env.BETTER_AUTH_URL, `http://127.0.0.1:${env.PORT}/api/auth/jwks`),
  });
  const mcp: McpDeps = {
    allowed,
    connections,
    grants,
    stalwartUrl: env.STALWART_URL,
    version: packageVersion,
    userOf: async (request) =>
      (await auth.api.getSession({ headers: request.headers }))?.user ?? null,
    login: (credentials) => loginAtStalwart(env.STALWART_URL, credentials),
    // The same task routes, as the agent's owner: the same rights, notices and live updates.
    tasksFor: (accounts, name) =>
      taskApiOf(createTaskRoutes({ ...taskNotices, accountsOf: accounts, nameOf: name })),
    oauthCaller: (request) => oauthCaller(request),
    revokeClient,
    // Guessing a password through an agent's sign-in counts like signing in (SIGN_IN_PER_MINUTE).
    mayTryPassword: createAttempts(env.SIGN_IN_PER_MINUTE),
    origin: env.BETTER_AUTH_URL,
  };
  app.route("/api/mcp-keys", createMcpKeyRoutes(mcp));
  app.route(
    "/api/mcp-oauth",
    createConsentRoutes({
      ...mcp,
      revokeClient,
      api: {
        consent: consentAt(env, auth),
        clientName: async (clientId, headers) =>
          (await auth.api.getOAuthClientPublic({ query: { client_id: clientId }, headers }))
            .client_name ?? null,
      },
    }),
  );
  // OAuth discovery for agents (RFC 9728, RFC 8414) lives at the root; Better Auth answers it.
  app.on(
    ["GET", "HEAD"],
    [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/*",
      "/.well-known/oauth-authorization-server/*",
    ],
    async (c) =>
      (await allowed())
        ? auth.handler(withClientIp(c.req.raw))
        : c.json({ error: AGENTS_OFF }, 404),
  );
  app.route(
    "/api/assistant",
    createAssistantRoutes({
      configOf: configFrom(policy.activeConnection),
      userOf: async (request) => {
        const found = await auth.api.getSession({ headers: request.headers });
        return found
          ? { sessionId: found.session.id, userId: found.user.id, email: found.user.email }
          : null;
      },
      grants,
      contextFor: (token, email) =>
        createToolContext({ stalwartUrl: env.STALWART_URL, token, email, tasksFor: mcp.tasksFor }),
      mayAsk: createAttempts(ASSISTANT_QUESTIONS_PER_MINUTE),
      mayWrite: createAttempts(ASSISTANT_CHANGES_PER_MINUTE),
    }),
  );
  const mcpEndpoint = createMcpEndpoint(mcp);
  app.all("/mcp", (c) => mcpEndpoint(c.req.raw));
  return mcp;
};
