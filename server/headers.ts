/**
 * Security headers the server sets itself, so they hold with any proxy in front, not only with the
 * Caddyfile's: the app's Content-Security-Policy, and hardened answers for downloads through the
 * JMAP pass-through.
 */
import { VIEW_PARAM } from "./jmap";

/** " <origin>" of an address, to add to a source list; "" without one. */
const source = (url?: string) => (url ? ` ${new URL(url).origin}` : "");
/** LiveKit's address may be given as http(s); the browser speaks WebSocket to it. */
const socketSource = (url?: string) => source(url?.replace(/^http/, "ws"));

/** The app's policy; Caddy adds it only where the server sent none (deploy/Caddyfile). */
export const appPolicy = (urls: { schreibzeug?: string; livekit?: string } = {}) =>
  [
    "default-src 'self'",
    "img-src 'self' data: blob: https:",
    // blob: für vertrauliche Sprachnachrichten, die erst der Browser entschlüsselt.
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    `frame-src 'self' blob:${source(urls.schreibzeug)}`,
    `connect-src 'self'${socketSource(urls.livekit)}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // No other site frames Kontext (clickjacking); X-Frame-Options for older browsers.
    "frame-ancestors 'self'",
  ].join("; ");

/** Sets the app's policy on a page that brings none of its own. */
export const withAppHeaders = (headers: Headers, policy: string): void => {
  if (!(headers.get("content-type") ?? "").startsWith("text/html")) return;
  if (!headers.has("content-security-policy")) headers.set("content-security-policy", policy);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "SAMEORIGIN");
};

/**
 * Was der Browser aufheben darf. Eine private Antwort gilt im Cache nur mit dem Cookie, mit dem sie
 * geholt wurde: Nach einer anderen Anmeldung fragt der Browser neu, auch wenn das Abmelden den Server
 * nie erreicht hat. Sagt eine Route der API nichts dazu, bleibt nichts: Ohne Angabe zeigte „Zurück“
 * die Antwort ohne Nachfrage wieder (RFC 9111, 6 „Relationship to Applications and Other Caches“).
 */
export const withCacheRules = (headers: Headers, pathname: string): void => {
  if (pathname.startsWith("/api/") && !headers.has("cache-control"))
    headers.set("cache-control", "no-store");
  if (/\bprivate\b/i.test(headers.get("cache-control") ?? "")) headers.append("vary", "Cookie");
};

const SHOWN = /^(image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)|application\/pdf)$/i;

/**
 * A download of a mail's part comes with the type the sender (or the URL's `accept`) gave. Opened
 * directly, or loaded by `<script src>`, it must not count as a page or a script of Kontext: what
 * is not an image or a PDF goes out as bytes, and nothing of it runs. Only the checked type goes
 * out, without what follows it: of "image/png;a,text/javascript" browsers take the last type
 * (Fetch, "extract a MIME type") and would run it as a script.
 */
export const hardenDownload = (headers: Headers): void => {
  const type = (headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
  headers.set("content-type", SHOWN.test(type) ? type : "application/octet-stream");
  headers.set("content-security-policy", "sandbox");
  headers.set("x-content-type-options", "nosniff");
  if (!headers.has("content-disposition")) headers.set("content-disposition", "attachment");
};

/** What a tab may show: PDFs and raster images, no SVG, which runs scripts. */
const VIEWED = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf)$/;

/**
 * An attachment opened in a tab (VIEW_PARAM): shown, and saved from there under the name at the end
 * of its address' path. Runs after `hardenDownload`; whatever a tab may not show stays the download
 * that made it. A PDF gets no `sandbox`, which could stop a browser's own viewer: it runs nothing
 * in this origin.
 */
export const showInTab = (headers: Headers, url: URL): void => {
  const type = (headers.get("content-type") ?? "").toLowerCase();
  if (!url.searchParams.has(VIEW_PARAM) || !VIEWED.test(type)) return;
  // The path is percent-encoded already, but for these, which RFC 8187 (§3.2.1) wants encoded too.
  const name = (url.pathname.split("/").at(-1) ?? "").replace(
    /['()*]/g,
    (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  headers.set("content-disposition", `inline; filename*=UTF-8''${name}`);
  if (type === "application/pdf") headers.set("content-security-policy", "frame-ancestors 'self'");
};

export const isDownload = (pathname: string) => pathname.startsWith("/jmap/download/");
