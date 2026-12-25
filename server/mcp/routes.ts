/**
 * Agents over MCP: /mcp answers with the tools for the bearer of an access key (or an OAuth
 * token, server/mcp/oauth.ts), /api/mcp-keys lets the signed-in person list their connections,
 * make keys and revoke either. Making a key asks for the password (and the two-factor code)
 * again: the key gets its own Stalwart sign-in, so revoking it ends exactly that access.
 */
import { Hono } from "hono";
import { z } from "zod";
import { createJmapClient } from "@/jmap/client";
import { listIdentities } from "@/jmap/mail";
import { accountRights, createFoldersOf, type JmapSessionAccount } from "../account-rights";
import type { Grants } from "../auth";
import type { SessionAccount } from "../categories/routes";
import type { SecondStepFor } from "../second-step";
import type { LoginResult } from "../stalwart";
import { tokenOrUnavailable, unavailable } from "../stalwart-away";
import {
  bearerToken,
  type Connections,
  isAccessKey,
  type McpCaller,
  type Scope,
} from "./connections";
import { createReader } from "./reader";
import { handleMcp } from "./server";
import type { ToolContext } from "./tool";
import { createWriter, type TaskApi } from "./writer";

const HOUR = 3_600_000;

export type McpDeps = {
  connections: Connections;
  grants: Pick<Grants, "accessToken" | "save">;
  stalwartUrl: string;
  version: string;
  /** The signed-in person (cookie session), or null. */
  userOf: (request: Request) => Promise<{ id: string; email: string } | null>;
  login: (credentials: { email: string; password: string; code?: string }) => Promise<LoginResult>;
  /** The second step to note for the new access (server/second-step.ts). */
  secondStepFor: SecondStepFor;
  /** Whether this person may try a password once more now (server/mcp/attempts.ts). */
  mayTryPassword: (userId: string) => boolean;
  /** The task routes as someone with these accounts and this name (for notices). */
  tasksFor: (accounts: () => Promise<SessionAccount[]>, name: () => Promise<string>) => TaskApi;
  /** The caller behind a bearer token that is no access key (OAuth), or null. */
  oauthCaller?: (request: Request, token: string | null) => Promise<McpCaller | Response | null>;
  /** Ob eine Verbindung ohne zweite Stufe gesperrt ist (server/second-step-gate). */
  locked?: (sessionId: string) => Promise<boolean>;
  /** Takes an OAuth client's consent and tokens away (a revoked or expired connection). */
  revokeClient?: (userId: string, clientId: string) => Promise<void>;
  /** How many changes one connection may make per hour. */
  writesPerHour?: number;
  /** Erlaubter Browser-Origin (BETTER_AUTH_URL) für die Origin-Prüfung gegen DNS-Rebinding. */
  origin?: string;
  fetch?: typeof fetch;
};

const newKeySchema = z.object({
  name: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(1024),
  code: z
    .string()
    .trim()
    .regex(/^\d{6,8}$/)
    .optional(),
  write: z.boolean().default(false),
});

/** RFC 6750 §3: a client without (valid) credentials learns how to authenticate. */
const unauthorized = (message: string) =>
  Response.json(
    { error: message },
    { status: 401, headers: { "www-authenticate": 'Bearer realm="kontext"' } },
  );

/** A JMAP client that talks to Stalwart directly with this token. */
export const clientWith = (stalwartUrl: string, token: string, base: typeof fetch) =>
  createJmapClient({
    origin: stalwartUrl,
    fetch: ((input: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("authorization", `Bearer ${token}`);
      return base(input, { ...init, headers });
    }) as typeof fetch,
  });

export type ToolContextDeps = {
  stalwartUrl: string;
  /** The Stalwart token the tools act with. */
  token: string;
  /** The person's address: their name when no identity has one. */
  email: string;
  tasksFor: McpDeps["tasksFor"];
  fetch?: typeof fetch;
};

/**
 * The reader and writer the tools use, acting as the holder of this token: the agents over /mcp
 * and the assistant in the chat (server/assistant/routes.ts).
 */
export const createToolContext = ({
  stalwartUrl,
  token,
  email,
  tasksFor,
  fetch: base = fetch,
}: ToolContextDeps): ToolContext => {
  const client = clientWith(stalwartUrl, token, base);
  // let: lebt über die Aufrufe dieses Kontexts; die Sitzung wird einmal gelesen und dann gemerkt.
  // Die Postfächer und Rechte, wie die Web-App sie sieht (account-rights.ts): Die Sitzung von
  // Stalwart führt jedes Konto, das irgendetwas geteilt hat, etwa einen Kalender, als schreibbar.
  let rights: Promise<SessionAccount[]> | null = null;
  const sessionAccounts = (): Promise<SessionAccount[]> => {
    rights ??= client
      .getSession()
      .then((session) =>
        accountRights(
          session.accounts as Record<string, JmapSessionAccount>,
          createFoldersOf(session.apiUrl, `Bearer ${token}`, base),
        ),
      );
    return rights;
  };
  const name = async () => {
    const own = (await sessionAccounts()).find((account) => account.isPersonal);
    const identities = own ? await listIdentities(client, own.id) : [];
    return identities[0]?.name || email;
  };
  const taskApi = tasksFor(sessionAccounts, name);
  const reader = createReader({ client, taskApi });
  return { reader, writer: createWriter({ client, reader, taskApi }) };
};

export const scopesFor = (write: boolean): Scope[] => (write ? ["read", "write"] : ["read"]);

export const createMcpEndpoint = (deps: McpDeps) => {
  const { connections, grants, stalwartUrl, version, tasksFor, fetch: base = fetch } = deps;
  const writesPerHour = deps.writesPerHour ?? 100;

  /** An access key, else (with OAuth) a token or the challenge that starts signing in. */
  const callerOf = async (request: Request): Promise<McpCaller | Response> => {
    const token = bearerToken(request.headers.get("authorization"));
    if (token && isAccessKey(token)) {
      return (
        (await connections.resolveKey(token)) ??
        unauthorized("Zugangsschlüssel unbekannt oder widerrufen")
      );
    }
    const oauth = deps.oauthCaller ? await deps.oauthCaller(request, token) : null;
    return (
      oauth ?? unauthorized(token ? "Zugang unbekannt oder widerrufen" : "Zugangsschlüssel fehlt")
    );
  };
  const expired = () => unauthorized("Zugang abgelaufen – bitte den Agenten neu verbinden");
  const orChallenge = (found: McpCaller | Response | null) =>
    found instanceof Response ? found : expired();

  /**
   * Ohne zweite Stufe gesperrt: Die Verbindung bleibt in der Liste ihrer Person. Ein OAuth-Agent verliert
   * nur die Zustimmung, damit sein nächster Versuch die Person fragt, die sich dann neu ausweist.
   */
  const refuseLocked = async (request: Request, caller: McpCaller): Promise<Response> => {
    if (caller.clientId && deps.oauthCaller) {
      await deps.revokeClient?.(caller.userId, caller.clientId);
      return orChallenge(await deps.oauthCaller(new Request(request.url), null));
    }
    return Response.json(
      {
        error:
          "Gesperrt: Ihre Firma verlangt eine zweite Stufe bei der Anmeldung. Bitte den Agenten in Kontext entfernen und neu verbinden.",
      },
      { status: 403 },
    );
  };

  return async (request: Request): Promise<Response> => {
    const caller = await callerOf(request);
    if (caller instanceof Response) return caller;
    if (await deps.locked?.(caller.sessionId)) return refuseLocked(request, caller);
    const token = await tokenOrUnavailable(grants, caller.sessionId);
    // Stalwart briefly away: the connection and its consent stay.
    if (token === "unavailable") return unavailable();
    if (!token) {
      // An OAuth connection is forgotten, consent included, so the agent's next try asks again.
      if (caller.clientId && deps.oauthCaller) {
        await connections.remove(caller.userId, caller.connectionId);
        await deps.revokeClient?.(caller.userId, caller.clientId);
        return orChallenge(await deps.oauthCaller(new Request(request.url), null));
      }
      return expired();
    }
    const context = createToolContext({
      stalwartUrl,
      token,
      email: caller.email,
      tasksFor,
      fetch: base,
    });
    return handleMcp(request, {
      context,
      scopes: caller.scopes,
      version,
      allowedOrigins: deps.origin ? [deps.origin] : [],
      guard: {
        mayWrite: async () =>
          (await connections.writesSince(caller.connectionId, new Date(Date.now() - HOUR))) <
          writesPerHour,
        log: (tool, summary) => connections.log(caller.connectionId, tool, summary),
      },
    });
  };
};

export const createMcpKeyRoutes = (deps: McpDeps) => {
  const { connections, grants, userOf, login, secondStepFor, mayTryPassword } = deps;
  const app = new Hono();

  app.get("/", async (c) => {
    const user = await userOf(c.req.raw);
    if (!user) return c.json({ error: "Nicht angemeldet" }, 401);
    return c.json({ connections: await connections.list(user.id) });
  });

  app.post("/", async (c) => {
    const user = await userOf(c.req.raw);
    if (!user) return c.json({ error: "Nicht angemeldet" }, 401);
    const parsed = newKeySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Name und Passwort fehlen." }, 400);
    const { name, password, code, write } = parsed.data;
    if (!mayTryPassword(user.id)) {
      return c.json({ error: "Zu viele Versuche – bitte in einer Minute noch einmal." }, 429);
    }
    const credentials = { email: user.email, password, code };
    const result = await login(credentials);
    if (result.status === "mfa") return c.json({ status: "mfa" as const });
    if (result.status === "failed") return c.json({ error: "Passwort oder Code falsch." }, 401);
    if (result.status === "unavailable") {
      return c.json({ error: "Der Mailserver antwortet gerade nicht." }, 503);
    }
    const secondStep = await secondStepFor(c.req.raw, credentials, result.tokens.accessToken);
    const sessionId = await connections.openSession(user.id, name);
    try {
      await grants.save(sessionId, result.tokens, { secondStep });
    } catch (error) {
      await connections.dropSession(sessionId);
      throw error;
    }
    const { key, info } = await connections.createKey(user.id, sessionId, name, scopesFor(write));
    return c.json({ status: "ok" as const, key, info });
  });

  app.delete("/:id", async (c) => {
    const user = await userOf(c.req.raw);
    if (!user) return c.json({ error: "Nicht angemeldet" }, 401);
    const removed = await connections.remove(user.id, c.req.param("id"));
    if (!removed) return c.json({ error: "Verbindung nicht gefunden" }, 404);
    // An OAuth client also loses its tokens, so it cannot just ask again silently.
    if (removed.clientId) await deps.revokeClient?.(user.id, removed.clientId);
    return c.json({ ok: true });
  });

  return app;
};
