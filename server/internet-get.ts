/**
 * Ein GET des Servers ins Internet an eine Adresse, die jemand anders bestimmt (ein Kalender-Abo,
 * die Website einer Absender-Domain): nur https, nur öffentliche Adressen (internet-host.ts), und
 * verbunden wird mit genau der geprüften Adresse (pinned-get.ts). So lässt sich der Server nicht auf
 * Stalwart, die Metadaten der Cloud oder andere Rechner im Netz richten. Weiterleitungen folgt er
 * von Hand; jedes Ziel wird wie die erste Adresse geprüft.
 */
import { dnsResolve, pinHost, type Resolve } from "./internet-host";
import { type Get, pinnedGet } from "./pinned-get";

const MAX_REDIRECTS = 3;

export type FetchDeps = {
  /** For the tests: instead of connecting to the checked address. */
  fetch?: typeof fetch;
  resolve?: Resolve;
  /** For the tests only: any address, also http and inside. */
  anyTarget?: boolean;
};

export type GetOptions = {
  headers: Record<string, string>;
  /** Je Verbindung gefragt: eine Frist für jede oder eine für alles zusammen. */
  signal: () => AbortSignal;
  /** Nur der Port von https (443), auch nach einer Weiterleitung. */
  webPortOnly?: boolean;
};

export type Answer =
  | { ok: true; response: Response; url: URL }
  | { ok: false; reason: "refused" | "unreachable" | "redirects" | "target" };

/** How to fetch this address, or null when it is not allowed. */
const connection = async (
  url: URL,
  { webPortOnly }: GetOptions,
  deps: FetchDeps,
): Promise<Get | null> => {
  if (deps.anyTarget) return deps.fetch ?? fetch;
  if (url.protocol !== "https:" || url.username || url.password) return null;
  // Den eigenen Port eines Schemas lässt URL weg.
  if (webPortOnly && url.port) return null;
  const pinned = await pinHost(url.hostname, deps.resolve ?? dnsResolve);
  if (!pinned) return null;
  return deps.fetch ?? pinnedGet(pinned.address);
};

/** Ruft `url` ab, erreicht über `hop` Weiterleitungen; nach MAX_REDIRECTS wird keiner mehr gefolgt. */
const follow = async (
  url: URL,
  options: GetOptions,
  deps: FetchDeps,
  hop: number,
): Promise<Answer> => {
  if (hop > MAX_REDIRECTS) return { ok: false, reason: "redirects" };
  const get = await connection(url, options, deps);
  if (!get) return { ok: false, reason: "refused" };
  const response = await get(url, {
    redirect: "manual",
    headers: options.headers,
    signal: options.signal(),
  }).catch(() => null);
  if (!response) return { ok: false, reason: "unreachable" };
  const next = response.headers.get("location");
  if (!(response.status >= 300 && response.status < 400 && next)) {
    return { ok: true, response, url };
  }
  const target = URL.parse(next, url);
  if (!target) return { ok: false, reason: "target" };
  return follow(target, options, deps, hop + 1);
};

/** Die Antwort und die Adresse, von der sie am Ende kam. */
export const internetGet = (url: URL, options: GetOptions, deps: FetchDeps = {}): Promise<Answer> =>
  follow(url, options, deps, 0);

/**
 * Liest den Körper bis höchstens `max` Bytes; `whole` sagt, ob das alles war. Bricht er ab, auch
 * weil die Frist um ist, wirft es.
 */
export const readUpTo = async (
  response: Response,
  max: number,
): Promise<{ bytes: Uint8Array; whole: boolean }> => {
  const reader = response.body?.getReader();
  if (!reader) return { bytes: new Uint8Array(), whole: true };
  const chunks: Uint8Array[] = [];
  // let: Der Stand über den Strom hinweg: wie viel schon gelesen ist. Eine Schleife mit Zähler
  // statt eines Aufrufs je Stück, weil ein fremder Server die Zahl der Stücke vorgibt und jeder
  // wartende Aufruf bis zum Ende des Körpers im Speicher bliebe.
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return { bytes: Buffer.concat(chunks), whole: true };
    chunks.push(value);
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return { bytes: Buffer.concat(chunks).subarray(0, max), whole: false };
    }
  }
};
