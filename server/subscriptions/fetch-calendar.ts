/**
 * Fetching a subscribed calendar file. Only https on the internet (internet-host.ts), so a
 * subscription cannot make the server read Stalwart, the cloud's metadata or another machine
 * inside; webcal:// is https. The connection goes to the address that was checked (pinned-get.ts).
 * Redirects are followed by hand, each target checked the same way. At most 5 MB and 15 seconds.
 */
import { dnsResolve, pinHost, type Resolve } from "../internet-host";
import { type Get, pinnedGet } from "./pinned-get";

export const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

export type FetchDeps = {
  /** For the tests: instead of connecting to the checked address. */
  fetch?: typeof fetch;
  resolve?: Resolve;
  /** For the tests only: any address, also http and inside. */
  anyTarget?: boolean;
};

export type Fetched = { ok: true; text: string } | { ok: false; error: string };

/** The address as the server reads it: webcal:// becomes https://; null if it is none. */
export const calendarUrl = (input: string): URL | null => {
  try {
    const url = new URL(input.trim().replace(/^webcals?:\/\//i, "https://"));
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
};

/** How to fetch this address, or null when it is not allowed. */
const connection = async (url: URL, deps: FetchDeps): Promise<Get | null> => {
  if (deps.anyTarget) return deps.fetch ?? fetch;
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const pinned = await pinHost(url.hostname, deps.resolve ?? dnsResolve);
  if (!pinned) return null;
  return deps.fetch ?? pinnedGet(pinned.address);
};

type Reader = ReadableStreamDefaultReader<Uint8Array>;

/**
 * Liest weiter, bis der Körper endet (true) oder mit `size` Bytes davor das Limit überschreitet
 * (false, der Rest wird nicht mehr gelesen). Der nächste Aufruf steht hinter einem `await`: der
 * Stack wächst nicht mit der Zahl der Stücke, in denen ein fremder Server den Körper schickt.
 */
const readInto = async (reader: Reader, chunks: Uint8Array[], size: number): Promise<boolean> => {
  const { value, done } = await reader.read();
  if (done) return true;
  const read = size + value.length;
  if (read > MAX_BYTES) {
    await reader.cancel();
    return false;
  }
  chunks.push(value);
  return readInto(reader, chunks, read);
};

/** Reads the body up to the limit; null if it is longer. */
const readLimited = async (response: Response): Promise<string | null> => {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  const whole = await readInto(reader, chunks, 0);
  return whole ? new TextDecoder().decode(Buffer.concat(chunks)) : null;
};

/** The answer of this address; null when it cannot be reached (in time). */
const answerOf = async (get: Get, url: URL): Promise<Response | null> => {
  try {
    return await get(url, {
      redirect: "manual",
      headers: { accept: "text/calendar, */*;q=0.5" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return null;
  }
};

/** The calendar in an answer that is no redirect. */
const calendarIn = async (response: Response): Promise<Fetched> => {
  if (!response.ok) return { ok: false, error: `Der Kalender antwortet mit ${response.status}.` };
  // The body can break off too, also when the time is up while it arrives.
  const text = await readLimited(response).catch(() => undefined);
  if (text === undefined) return { ok: false, error: "Der Kalender ist nicht erreichbar." };
  if (text === null) return { ok: false, error: "Der Kalender ist größer als 5 MB." };
  if (!/^\s*BEGIN:VCALENDAR/i.test(text)) {
    return { ok: false, error: "Unter dieser Adresse liegt kein Kalender (iCal)." };
  }
  return { ok: true, text };
};

/**
 * Fetches `url`, which was reached over `hop` redirects. Every target is checked like the first
 * address before anything connects to it; after MAX_REDIRECTS none is followed any more.
 */
const follow = async (url: URL, deps: FetchDeps, hop: number): Promise<Fetched> => {
  if (hop > MAX_REDIRECTS) return { ok: false, error: "Zu viele Weiterleitungen." };
  const get = await connection(url, deps);
  if (!get) {
    return { ok: false, error: "Diese Adresse ruft Kontext nicht ab: nur https im Internet." };
  }
  const response = await answerOf(get, url);
  if (!response) return { ok: false, error: "Der Kalender ist nicht erreichbar." };
  const next = response.headers.get("location");
  if (!(response.status >= 300 && response.status < 400 && next)) return calendarIn(response);
  const target = URL.parse(next, url);
  if (!target) return { ok: false, error: "Der Kalender leitet auf keine gültige Adresse." };
  return follow(target, deps, hop + 1);
};

export const fetchCalendar = async (input: string, deps: FetchDeps = {}): Promise<Fetched> => {
  const url = calendarUrl(input);
  if (!url) return { ok: false, error: "Das ist keine Kalender-Adresse." };
  return follow(url, deps, 0);
};
