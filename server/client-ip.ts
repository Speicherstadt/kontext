import { createClientIp } from "@speicherstadt/auth-security/client-ip";

/**
 * Loopback und private Netze: Caddy aus deploy/compose.yaml erreicht Kontext über das Container-Netz.
 * Weil auch Clients aus diesen Netzen kommen können (Heimnetz, VPN), zählt ohne eigene Angabe
 * genau ein Proxy (der letzte Eintrag in X-Forwarded-For). Mit TRUSTED_PROXIES gelten genau die
 * genannten Netze, auch mehrere Proxys hintereinander.
 */
const DEFAULT_PROXIES = [
  "127.0.0.0/8",
  "::1",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "fc00::/7",
];

/** Interner Header für Better Auth; ein von außen mitgeschickter Wert wird immer ersetzt oder entfernt. */
export const CLIENT_IP_HEADER = "x-kontext-client-ip";

export type ClientIpResolver = (headers: Headers, remoteAddress?: string | null) => string | null;

/**
 * Liest die direkte Gegenstelle aus Honos `c.env`: im Betrieb reicht Bun.serve den `Bun.Server`
 * direkt durch (`requestIP`), damit auch `createBunWebSocket` `server.upgrade` weiterfindet.
 */
export const remoteAddressOf = (bindings: unknown, request: Request): string | null | undefined => {
  if (!bindings || typeof bindings !== "object") return undefined;
  if ("requestIP" in bindings && typeof bindings.requestIP === "function") {
    const info = (bindings.requestIP as (req: Request) => { address?: string } | null)(request);
    return info?.address ?? null;
  }
  if ("remoteAddress" in bindings) {
    return (bindings as { remoteAddress?: string | null }).remoteAddress ?? null;
  }
  return undefined;
};

export const createKontextClientIp = (trustedProxies?: readonly string[]): ClientIpResolver => {
  const resolve = trustedProxies?.length
    ? createClientIp({ trustedProxies })
    : createClientIp({ trustedProxies: DEFAULT_PROXIES, maxProxies: 1 });
  // Ohne Gegenstelle (In-Prozess-Tests ohne Netz) wie ein Proxy auf Loopback behandeln.
  return (headers, remoteAddress) =>
    resolve(headers, remoteAddress === undefined ? "127.0.0.1" : remoteAddress);
};

const defaultResolver = createKontextClientIp();
const requestIps = new WeakMap<Request, string | null>();

/** Merkt die geprüfte Client-Adresse zur Anfrage (aus app.ts); von außen nicht fälschbar. */
export const attachClientIp = (request: Request, ip: string | null): void => {
  requestIps.set(request, ip);
};

/**
 * Geprüfte Client-Adresse zur Anfrage: aus der Middleware in app.ts, oder – in isolierten
 * Routen-Tests ohne app.ts – über den Standard-Resolver auf Loopback.
 */
export const clientIpOf = (request: Request): string | null =>
  requestIps.has(request) ? (requestIps.get(request) ?? null) : defaultResolver(request.headers);

/** Kopie der Anfrage mit der geprüften Adresse in CLIENT_IP_HEADER (ohne fremden Header). */
export const withClientIp = (request: Request, ip = clientIpOf(request)): Request => {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(request.url, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    signal: request.signal,
    duplex: "half",
  } as RequestInit);
};
