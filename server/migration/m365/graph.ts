/**
 * A small Microsoft Graph client for the move: app-only token (client credentials,
 * https://learn.microsoft.com/entra/identity-platform/v2-oauth2-client-creds-grant-flow), paged
 * GETs (@odata.nextLink) and waiting when Graph throttles (429 with Retry-After).
 */
import { pagesInTurn } from "../../in-turn";

export type M365Credentials = { tenantId: string; clientId: string; clientSecret: string };
export type GraphUrls = { login: string; graph: string };

export const MICROSOFT: GraphUrls = {
  login: "https://login.microsoftonline.com",
  graph: "https://graph.microsoft.com/v1.0",
};

/** German local times for calendar reads (Graph uses Windows zone names here). */
export const GERMAN_TIME = 'outlook.timezone="W. Europe Standard Time"';

type Page<T> = { value: T[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string };

const MAX_RETRIES = 5;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const createGraph = (
  credentials: M365Credentials,
  urls: GraphUrls = MICROSOFT,
  fetchFn: typeof fetch = fetch,
) => {
  // let: Der App-Token lebt über die Aufrufe hinweg, bis er abläuft: authorize() setzt ihn, jedes
  // send() liest ihn.
  let token: { value: string; until: number } | null = null;

  /** A token for the app; null or Microsoft's reason when the credentials are wrong. */
  const authorize = async (): Promise<{ ok: true } | { ok: false; error: string }> => {
    const response = await fetchFn(
      `${urls.login}/${encodeURIComponent(credentials.tenantId)}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: credentials.clientId,
          client_secret: credentials.clientSecret,
          scope: "https://graph.microsoft.com/.default",
          grant_type: "client_credentials",
        }),
      },
    );
    const body = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!response.ok || !body.access_token) {
      return { ok: false, error: body.error_description?.split("\r\n")[0] ?? `${response.status}` };
    }
    token = {
      value: body.access_token,
      until: Date.now() + ((body.expires_in ?? 3600) - 60) * 1000,
    };
    return { ok: true };
  };

  /** Ein GET; `attempt` zählt die Versuche davor, höchstens fünf. */
  const send = async (url: string, prefer?: string, attempt = 0): Promise<Response> => {
    if (!token || token.until < Date.now()) {
      const authorized = await authorize();
      if (!authorized.ok) throw new Error(`Microsoft-Anmeldung: ${authorized.error}`);
    }
    const response = await fetchFn(url.startsWith("http") ? url : `${urls.graph}${url}`, {
      headers: { authorization: `Bearer ${token!.value}`, ...(prefer ? { prefer } : {}) },
    });
    // Graph throttles busy tenants; it says how long to wait (at most a few minutes here).
    if ((response.status === 429 || response.status === 503) && attempt < MAX_RETRIES) {
      const wait = Number(response.headers.get("retry-after") ?? "10");
      await sleep(Math.min(wait, 300) * 1000);
      return send(url, prefer, attempt + 1);
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(`Microsoft Graph ${response.status}: ${body.error?.message ?? url}`);
    }
    return response;
  };

  const get = async <T>(url: string, prefer?: string): Promise<T> =>
    (await (await send(url, prefer)).json()) as T;

  /** All pages of a list; for a delta query also the link for the next run. */
  const all = async <T>(url: string, prefer?: string) => {
    const read = async (link: string) => {
      const page = await get<Page<T>>(link, prefer);
      return {
        page: { items: [...page.value], deltaLink: page["@odata.deltaLink"] },
        next: page["@odata.nextLink"] || undefined,
      };
    };
    const pages = url ? await pagesInTurn(read, url) : [];
    return {
      items: pages.flatMap((page) => page.items),
      // Der letzte Link, den eine Seite nennt: Graph gibt ihn auf der letzten Seite einer Delta-
      // Abfrage.
      deltaLink: pages.findLast((page) => page.deltaLink != null)?.deltaLink,
    };
  };

  /** The raw message (MIME), for Email/import. */
  const mime = async (user: string, messageId: string): Promise<Uint8Array> =>
    new Uint8Array(
      await (
        await send(
          `/users/${encodeURIComponent(user)}/messages/${encodeURIComponent(messageId)}/$value`,
        )
      ).arrayBuffer(),
    );

  return { authorize, get, all, mime };
};

export type Graph = ReturnType<typeof createGraph>;
