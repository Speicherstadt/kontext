/**
 * Holt das Logo einer Domain von ihrer eigenen Website, ohne einen Dienst dazwischen: das Icon, das
 * die Startseite nennt, sonst die üblichen Adressen. Nur aus dem Internet (internet-get.ts) über Port
 * 443, damit niemand über den Server andere Dienste abklopft, alles zusammen in höchstens 20 Sekunden.
 */
import { type FetchDeps, internetGet, readUpTo } from "../internet-get";
import { iconLinks } from "./icon-links";
import { type Logo, logoOf, MAX_LOGO_BYTES } from "./image";

/** Die Icons stehen im Kopf der Seite; der Rest wird nicht gelesen. */
const MAX_PAGE_BYTES = 512_000;
const TIMEOUT_MS = 20_000;
const MAX_ICONS = 5;

/** `reached`: ob die Startseite zu lesen war; sonst sagt ein fehlendes Logo nichts. */
export type LogoAnswer = { reached: boolean; logo: Logo | null };

/** `stop` bricht den Abruf ab, auch mitten in einer Verbindung. */
export type FetchLogo = (domain: string, stop: AbortSignal) => Promise<LogoAnswer>;

const NOT_REACHED: LogoAnswer = { reached: false, logo: null };

/** Sobald `signal` abbricht: Wer auf einen Nameserver wartet, merkt davon sonst nichts. */
const givenUp = (signal: AbortSignal): Promise<LogoAnswer> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve(NOT_REACHED);
    signal.addEventListener("abort", () => resolve(NOT_REACHED), { once: true });
  });

/** Startseite, dann Icon um Icon; nach dem Abbruch fängt er nichts Neues mehr an. */
const search = async (
  domain: string,
  signal: AbortSignal,
  userAgent: string,
  deps: FetchDeps,
): Promise<LogoAnswer> => {
  const get = (url: URL, accept: string) =>
    internetGet(
      url,
      {
        headers: { accept, "user-agent": userAgent },
        signal: () => signal,
        webPortOnly: true,
      },
      deps,
    );

  /** Die Startseite: ihre Adresse nach allen Weiterleitungen und ihr Anfang; null ohne Antwort. */
  const startPage = async (
    host: string,
  ): Promise<{ url: URL; html: string; found: boolean } | null> => {
    const answer = await get(new URL(`https://${host}/`), "text/html");
    if (!answer.ok) return null;
    const body = await readUpTo(answer.response, MAX_PAGE_BYTES).catch(() => null);
    return {
      url: answer.url,
      html: body ? new TextDecoder().decode(body.bytes) : "",
      found: answer.response.ok && body !== null,
    };
  };

  const logoAt = async (url: URL): Promise<Logo | null> => {
    const answer = await get(url, "image/png, image/x-icon, */*;q=0.1");
    if (!answer.ok || !answer.response.ok) return null;
    const body = await readUpTo(answer.response, MAX_LOGO_BYTES).catch(() => null);
    return body?.whole ? logoOf(body.bytes) : null;
  };

  const page =
    (await startPage(domain)) ?? (signal.aborted ? null : await startPage(`www.${domain}`));
  if (!page) return NOT_REACHED;
  const usual = ["/apple-touch-icon.png", "/favicon.ico"].map((path) => new URL(path, page.url));
  const named = iconLinks(page.html, page.url).slice(0, MAX_ICONS);
  for (const href of new Set([...named, ...usual].map((url) => url.href))) {
    if (signal.aborted) break;
    const logo = await logoAt(new URL(href));
    if (logo) return { reached: true, logo };
  }
  // Lief die Frist ab, ist offen, ob es eins gibt.
  return { reached: page.found && !signal.aborted, logo: null };
};

export const createFetchLogo =
  (userAgent: string, deps: FetchDeps = {}, timeoutMs = TIMEOUT_MS): FetchLogo =>
  (domain, stop) => {
    const signal = AbortSignal.any([AbortSignal.timeout(timeoutMs), stop]);
    return Promise.race([search(domain, signal, userAgent, deps), givenUp(signal)]);
  };
