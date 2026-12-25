/**
 * Who is asking, from their sign-in session: the mailbox accounts of their JMAP session (asked of
 * Stalwart with their token, sorted by `accountRights`) and their display name (from their
 * identity). Kept for half a minute per session – "schreibt …" asks every three seconds; changed
 * access counts after that, or at once when the app fetches its JMAP session again (`forget`).
 */
import {
  accountRights,
  callsPerRequest,
  createFoldersOf,
  type JmapSessionAccount,
} from "./account-rights";
import type { Auth, Grants } from "./auth";
import type { SessionAccount } from "./categories/routes";
import type { Env } from "./env";
import { chunks } from "./migration/pim";

export type SessionInfo = { sessionId: string; accounts: SessionAccount[]; name: string };

/** An address one may send as, with the name that goes with it. */
export type Sender = { email: string; name: string };

const FRESH_MS = 30_000;

/** The same path on the Stalwart the server talks to (the session may name the public host). */
const onStalwart = (env: Env, url: string) => {
  const parsed = new URL(url);
  return `${env.STALWART_URL}${parsed.pathname}${parsed.search}`;
};

type JmapSession = {
  apiUrl: string;
  capabilities?: Record<string, { maxCallsInRequest?: number } | undefined>;
  accounts: Record<string, JmapSessionAccount>;
  primaryAccounts: Record<string, string>;
};

/** The display name the person sends mail as, else their address. */
const displayName = async (env: Env, token: string, session: JmapSession, email: string) => {
  const accountId = session.primaryAccounts["urn:ietf:params:jmap:mail"];
  if (!accountId) return email;
  const response = await fetch(onStalwart(env, session.apiUrl), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      using: ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:submission"],
      methodCalls: [["Identity/get", { accountId }, "i"]],
    }),
  }).catch(() => null);
  if (!response?.ok) return email;
  const { methodResponses } = (await response.json()) as {
    methodResponses: [string, { list?: { email: string; name: string }[] }][];
  };
  const identities = methodResponses[0]?.[1].list ?? [];
  const own = identities.find((identity) => identity.email.toLowerCase() === email.toLowerCase());
  return own?.name || identities[0]?.name || email;
};

/** The display name behind a Stalwart token: what the person sends mail as, else the address. */
export const createNameOf = (env: Env) => async (token: string, email: string) => {
  const response = await fetch(`${env.STALWART_URL}/jmap/session`, {
    headers: { authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!response?.ok) return email;
  return displayName(env, token, (await response.json()) as JmapSession, email);
};

type InfoOf = (request: Request) => Promise<SessionInfo | null>;

/**
 * The addresses the person may send as: the identities of the mailboxes they may write to (their
 * own, a shared one with "Lesen und senden"), as Stalwart lists them.
 */
const createSendersOf =
  (env: Env, grants: Grants, infoOf: InfoOf) =>
  async (request: Request): Promise<Sender[] | null> => {
    const info = await infoOf(request);
    const token = info && (await grants.accessToken(info.sessionId));
    if (!info || !token) return null;
    const response = await fetch(`${env.STALWART_URL}/jmap/session`, {
      headers: { authorization: `Bearer ${token}` },
    }).catch(() => null);
    if (!response?.ok) return null;
    const jmap = (await response.json()) as JmapSession;
    const writable = info.accounts.filter((account) => !account.isReadOnly).map(({ id }) => id);
    const lists = await Promise.all(
      chunks(writable, callsPerRequest(jmap)).map(async (ids) => {
        const answer = await fetch(onStalwart(env, jmap.apiUrl), {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({
            using: ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:submission"],
            methodCalls: ids.map((accountId) => ["Identity/get", { accountId }, accountId]),
          }),
        }).catch(() => null);
        if (!answer?.ok) return [];
        const { methodResponses } = (await answer.json()) as {
          methodResponses: [string, { list?: Sender[] }][];
        };
        return methodResponses.flatMap(([name, args]) =>
          name === "Identity/get" ? (args.list ?? []) : [],
        );
      }),
    );
    return lists.flat().map(({ email, name }) => ({ email: email.toLowerCase(), name }));
  };

const createIsGroup = (env: Env, grants: Grants, infoOf: InfoOf) => {
  // Ob ein Konto eine Gruppe ist, ändert sich nicht; ohne Antwort wird beim nächsten Mal gefragt.
  const groups = new Map<string, boolean>();

  /** Ob ein Konto, das die Person öffnen darf, ein gemeinsames Postfach ist (Principal „group“). */
  return async (request: Request, accountId: string): Promise<boolean> => {
    const found = groups.get(accountId);
    if (found !== undefined) return found;
    const info = await infoOf(request);
    const own = info?.accounts.find((account) => account.isPersonal)?.id;
    const token = info && (await grants.accessToken(info.sessionId));
    if (!own || !token) return false;
    const response = await fetch(`${env.STALWART_URL}/jmap/`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        using: ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:principals"],
        methodCalls: [
          ["Principal/get", { accountId: own, ids: [accountId], properties: ["type"] }, "p"],
        ],
      }),
    }).catch(() => null);
    if (!response?.ok) return false;
    const { methodResponses } = (await response.json()) as {
      methodResponses: [string, { list?: { type?: string }[] }][];
    };
    const type = methodResponses[0]?.[1].list?.[0]?.type;
    if (type) groups.set(accountId, type === "group");
    return type === "group";
  };
};

export const createSessionInfo = (env: Env, auth: Auth, grants: Grants) => {
  // The question itself, not its answer: `forget` drops one still under way, too.
  const known = new Map<string, { info: Promise<SessionInfo | null>; until: number }>();

  const ask = async (sessionId: string, email: string): Promise<SessionInfo | null> => {
    const token = await grants.accessToken(sessionId);
    if (!token) return null;
    const response = await fetch(`${env.STALWART_URL}/jmap/session`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const jmap = (await response.json()) as JmapSession;
    return {
      sessionId,
      accounts: await accountRights(
        jmap.accounts,
        createFoldersOf(
          onStalwart(env, jmap.apiUrl),
          `Bearer ${token}`,
          fetch,
          callsPerRequest(jmap),
        ),
      ),
      name: await displayName(env, token, jmap, email),
    };
  };

  const infoOf = async (request: Request): Promise<SessionInfo | null> => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return null;
    const { id } = session.session;
    const now = Date.now();
    const cached = known.get(id);
    if (cached && cached.until > now) return cached.info;
    for (const [other, entry] of known) if (entry.until <= now) known.delete(other);
    const entry = { info: ask(id, session.user.email), until: now + FRESH_MS };
    known.set(id, entry);
    // Only an answer is kept, no failure.
    const drop = () => {
      if (known.get(id) === entry) known.delete(id);
    };
    try {
      const info = await entry.info;
      if (!info) drop();
      return info;
    } catch (error) {
      drop();
      throw error;
    }
  };

  /** Someone's app fetches its JMAP session (src/jmap/client.ts): their access may have changed. */
  const forget = async (request: Request): Promise<void> => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session) known.delete(session.session.id);
  };

  return {
    infoOf,
    forget,
    accountsOf: async (request: Request) => (await infoOf(request))?.accounts ?? null,
    sendersOf: createSendersOf(env, grants, infoOf),
    isGroup: createIsGroup(env, grants, infoOf),
  };
};
