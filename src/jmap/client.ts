/**
 * A small JMAP client (RFC 8620) built from functions. It is used by the app in the browser and
 * by the dev scripts under Bun, so it only relies on `fetch`.
 */

import { bytesToBase64 } from "@/lib/bytes";
import { asksSecondStep } from "@/lib/second-step-required";
import { z } from "@/lib/zod";
import { fillTemplate } from "../../server/jmap";

export const CAPABILITIES = {
  core: "urn:ietf:params:jmap:core",
  mail: "urn:ietf:params:jmap:mail",
  submission: "urn:ietf:params:jmap:submission",
  contacts: "urn:ietf:params:jmap:contacts",
  calendars: "urn:ietf:params:jmap:calendars",
  principals: "urn:ietf:params:jmap:principals",
  availability: "urn:ietf:params:jmap:principals:availability",
  blob: "urn:ietf:params:jmap:blob",
  contactsParse: "urn:ietf:params:jmap:contacts:parse",
  calendarsParse: "urn:ietf:params:jmap:calendars:parse",
  metadata: "urn:ietf:params:jmap:metadata",
  mdn: "urn:ietf:params:jmap:mdn",
  stalwart: "urn:stalwart:jmap",
} as const;

export const DEFAULT_USING = [
  CAPABILITIES.core,
  CAPABILITIES.mail,
  CAPABILITIES.submission,
  CAPABILITIES.contacts,
  CAPABILITIES.calendars,
  CAPABILITIES.metadata,
];

const sessionSchema = z.object({
  username: z.string(),
  apiUrl: z.string(),
  downloadUrl: z.string(),
  uploadUrl: z.string(),
  eventSourceUrl: z.string(),
  state: z.string(),
  primaryAccounts: z.record(z.string(), z.string()),
  accounts: z.record(
    z.string(),
    z.object({
      name: z.string(),
      isPersonal: z.boolean(),
      isReadOnly: z.boolean(),
      accountCapabilities: z.record(z.string(), z.unknown()),
    }),
  ),
});

export type Session = z.infer<typeof sessionSchema>;

export type Credentials = { username: string; password: string };

/** One method call as JMAP sends it: name, arguments, call id. */
export type Invocation = [string, Record<string, unknown>, string];

export type JmapError = Error & { type: string; status?: number };

export const jmapError = (message: string, type: string, status?: number): JmapError =>
  Object.assign(new Error(message), { name: "JmapError", type, status });

export const isJmapError = (error: unknown): error is JmapError =>
  error instanceof Error && error.name === "JmapError";

export type JmapClient = ReturnType<typeof createJmapClient>;

/**
 * The server announces absolute URLs with its own public host. The app reaches the server through
 * the same origin (Vite proxy in dev, Caddy in production), so only the path of each URL is used.
 */
export const toOrigin = (url: string, origin: string): string =>
  url.replace(/^[a-z]+:\/\/[^/]+/i, origin);

export { fillTemplate };

export const basicAuth = ({ username, password }: Credentials): string =>
  `Basic ${bytesToBase64(new TextEncoder().encode(`${username}:${password}`))}`;

/**
 * More requests of the account at once than the server takes (`maxConcurrentRequests` in the
 * session): a request error "limit" with status 400 (RFC 8620 §3.6.1; Stalwart's
 * crates/jmap-proto/src/error/request.rs `RequestLimitError::ConcurrentRequest`). Nothing was
 * done, so asking again a moment later is safe - also for a method that changes something.
 */
export const isConcurrencyLimit = async (response: Response): Promise<boolean> => {
  if (response.status !== 400) return false;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { limit?: unknown } | null;
  return body?.limit === "maxConcurrentRequests";
};

/** Pauses before asking again while the server is busy with the account's other requests. */
const BUSY_RETRY_MS = [100, 300, 1_000, 2_000];

type ClientOptions = {
  /** Origin of the server, e.g. "http://127.0.0.1:18080"; in the browser the page's own origin. */
  origin: string;
  /**
   * Basic auth straight to Stalwart, for the dev scripts and tests. The app leaves it out: its
   * session cookie goes to the Kontext server, which adds the Stalwart token.
   */
  credentials?: Credentials;
  /** Called when the server answers 401, e.g. because the session ended. */
  onUnauthorized?: () => void;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Eine schon bekannte Sitzung, etwa vom Gerät (src/offline); sonst fragt er den Server. */
  session?: Session;
  /** Called when the company demands a second step and this sign-in has none. */
  onSecondStepRequired?: () => void;
  wait?: (ms: number) => Promise<unknown>;
};

/** Up to `length` bytes from the start of a response's body; the rest is not read. */
const readHead = async (response: Response, length: number): Promise<Uint8Array> => {
  const head = new Uint8Array(length);
  const reader = response.body?.getReader();
  const fill = async (filled: number): Promise<number> => {
    if (!reader || filled >= length) return filled;
    const { done, value } = await reader.read();
    if (done) return filled;
    const take = value.subarray(0, length - filled);
    head.set(take, filled);
    return fill(filled + take.length);
  };
  const filled = await fill(0);
  await reader?.cancel();
  return head.subarray(0, filled);
};

/** Downloads of blobs (RFC 8620 §6.2) for one client. */
const createDownloads = (
  getSession: () => Promise<Session>,
  doFetch: (input: string, init?: RequestInit) => Promise<Response>,
  authHeaders: Record<string, string>,
) => {
  const downloadUrl = async (accountId: string, blobId: string, name: string, type: string) => {
    const { downloadUrl: template } = await getSession();
    return fillTemplate(template, { accountId, blobId, name, type });
  };

  const download = async (accountId: string, blobId: string, name: string, type: string) => {
    const response = await doFetch(await downloadUrl(accountId, blobId, name, type), {
      headers: authHeaders,
    });
    if (!response.ok) throw jmapError(await response.text(), "download", response.status);
    return response.blob();
  };

  /**
   * The first `length` bytes of a blob: asked for with Range (Stalwart answers it at the download
   * endpoint, crates/http/src/request.rs), and the stream is dropped after them in case the whole
   * file comes anyway.
   */
  const downloadHead = async (
    accountId: string,
    blobId: string,
    name: string,
    type: string,
    length: number,
  ): Promise<Uint8Array> => {
    const response = await doFetch(await downloadUrl(accountId, blobId, name, type), {
      headers: { ...authHeaders, range: `bytes=0-${length - 1}` },
    });
    if (!response.ok) throw jmapError(await response.text(), "download", response.status);
    return readHead(response, length);
  };

  return { downloadUrl, download, downloadHead };
};

/**
 * Keeps the session current: every answer names the session's state, and another one than the
 * known means its accounts or rights changed, so it is fetched again (RFC 8620 §3.4). Stalwart's
 * state covers memberships and what others share (`session_state` in
 * crates/common/src/auth/access_token.rs).
 */
const createSessionWatch = (
  knownState: () => string | undefined,
  fetchSession: () => Promise<Session>,
) => {
  const listeners = new Set<(session: Session) => void>();
  // let: lebt über alle Antworten; reiht das Holen, damit viele Antworten mit demselben neuen Stand
  // die Sitzung nur einmal holen.
  let renewing: Promise<void> = Promise.resolve();
  const renew = async (state: string) => {
    const before = knownState();
    if (state === before) return;
    const session = await fetchSession();
    if (session.state !== before) for (const listener of listeners) listener(session);
  };
  return {
    heard: (state: string | undefined) => {
      if (state === undefined || state === knownState()) return;
      // A failed fetch is made up for by the next answer.
      renewing = renewing.then(() => renew(state)).catch(() => undefined);
    },
    /** Hears each session that replaced another; the function it returns stops that. */
    onSessionChange: (listener: (session: Session) => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/** A method that failed is answered with "error" in its place (RFC 8620 §3.6.2). */
const throwMethodError = (responses: Invocation[], allowed: readonly string[]): void => {
  const failed = responses.find(
    ([name, result]) => name === "error" && !allowed.includes(String(result.type)),
  )?.[1];
  if (!failed) return;
  throw jmapError(String(failed.description ?? failed.type), String(failed.type ?? "serverFail"));
};

/** Lädt eine Datei hoch; ihre Kennung nennen danach die Aufrufe. */
const createUpload =
  (
    getSession: () => Promise<Session>,
    doFetch: (input: string, init?: RequestInit) => Promise<Response>,
    authHeaders: Record<string, string>,
  ) =>
  async (accountId: string, data: Blob | string, type: string) => {
    const { uploadUrl } = await getSession();
    const response = await doFetch(fillTemplate(uploadUrl, { accountId }), {
      method: "POST",
      headers: { "content-type": type, ...authHeaders },
      body: data,
    });
    if (!response.ok) throw jmapError(await response.text(), "upload", response.status);
    return (await response.json()) as { blobId: string; size: number; type: string };
  };

export const createJmapClient = ({
  origin,
  credentials,
  onUnauthorized,
  onSecondStepRequired,
  fetch: baseFetch = fetch,
  session: known,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: ClientOptions) => {
  const authHeaders: Record<string, string> = credentials
    ? { authorization: basicAuth(credentials) }
    : {};
  // let: Zustand des Clients über alle Aufrufe; die Sitzung wird einmal geholt und dann gemerkt.
  let session = known;

  /** Fragt erneut, solange der Server beschäftigt ist, je nach der nächsten Pause in `delays`. */
  const fetchUntilFree = async (
    input: string,
    init: RequestInit,
    delays: readonly number[],
  ): Promise<Response> => {
    const response = await baseFetch(input, { credentials: "same-origin", ...init });
    const [delay, ...later] = delays;
    if (delay === undefined || !(await isConcurrencyLimit(response))) return response;
    await wait(delay);
    return fetchUntilFree(input, init, later);
  };

  const doFetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const response = await fetchUntilFree(input, init, BUSY_RETRY_MS);
    if (response.status === 401) onUnauthorized?.();
    if (onSecondStepRequired && (await asksSecondStep(response))) onSecondStepRequired();
    return response;
  };

  const fetchSession = async (): Promise<Session> => {
    const response = await doFetch(`${origin}/jmap/session`, { headers: authHeaders });
    if (response.status === 401) throw jmapError("Anmeldung fehlgeschlagen", "unauthorized", 401);
    if (!response.ok)
      throw jmapError(`Server antwortet nicht (${response.status})`, "network", response.status);
    const raw = sessionSchema.parse(await response.json());
    session = {
      ...raw,
      apiUrl: toOrigin(raw.apiUrl, origin),
      downloadUrl: toOrigin(raw.downloadUrl, origin),
      uploadUrl: toOrigin(raw.uploadUrl, origin),
      eventSourceUrl: toOrigin(raw.eventSourceUrl, origin),
    };
    return session;
  };

  const getSession = async (): Promise<Session> => session ?? fetchSession();
  const { heard, onSessionChange } = createSessionWatch(() => session?.state, fetchSession);

  /**
   * Sends method calls and returns the responses in order; a method-level error throws, except the
   * types in `allowed`, which the caller finds among the responses.
   */
  const request = async (
    methodCalls: Invocation[],
    using: string[] = DEFAULT_USING,
    allowed: readonly string[] = [],
  ): Promise<Invocation[]> => {
    const { apiUrl } = await getSession();
    const response = await doFetch(apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders },
      body: JSON.stringify({ using, methodCalls }),
    });
    if (!response.ok) {
      const text = await response.text();
      throw jmapError(text || response.statusText, "request", response.status);
    }
    const body = (await response.json()) as {
      methodResponses: Invocation[];
      sessionState?: string;
    };
    // Before an error throws: asking for an account no longer shared is answered with one.
    heard(body.sessionState);
    throwMethodError(body.methodResponses, allowed);
    return body.methodResponses;
  };

  /** One method call, returning its arguments. */
  const call = async <T = Record<string, unknown>>(
    name: string,
    args: Record<string, unknown>,
    using?: string[],
  ): Promise<T> => {
    const [first] = await request([[name, args, "0"]], using);
    return first![1] as T;
  };

  const upload = createUpload(getSession, doFetch, authHeaders);
  const { downloadUrl, download, downloadHead } = createDownloads(getSession, doFetch, authHeaders);

  return {
    authHeaders,
    fetch: doFetch,
    getSession,
    fetchSession,
    onSessionChange,
    request,
    call,
    upload,
    download,
    downloadUrl,
    downloadHead,
  };
};

/** Throws when a /set call did not create, update or destroy everything it was asked to. */
export const assertSetOk = (result: Record<string, unknown>, what: string): void => {
  for (const key of ["notCreated", "notUpdated", "notDestroyed"]) {
    const failed = result[key] as Record<string, { type: string; description?: string }> | null;
    if (failed && Object.keys(failed).length > 0) {
      const [id, err] = Object.entries(failed)[0]!;
      throw jmapError(`${what}: ${id} ${err.description ?? err.type}`, err.type);
    }
  }
};

/** Like `assertSetOk`, but what was to be destroyed may be gone already (deleted in another tab). */
export const assertSetOrGone = (result: Record<string, unknown>, what: string): void => {
  const kept = (result.notDestroyed ?? {}) as Record<string, { type: string }>;
  const refused = Object.entries(kept).filter(([, error]) => error.type !== "notFound");
  assertSetOk({ ...result, notDestroyed: Object.fromEntries(refused) }, what);
};
