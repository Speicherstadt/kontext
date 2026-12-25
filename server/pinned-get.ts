/**
 * A GET over https to one checked address (pinHost in internet-host.ts): the connection goes to
 * that very address and not to the name again, so the name cannot point inside meanwhile (DNS
 * rebinding). TLS still checks the certificate against the name in the URL.
 */
import type { IncomingMessage } from "node:http";
import { request } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";

export type Get = (
  url: URL,
  init: { redirect: "manual"; headers: Record<string, string>; signal: AbortSignal },
) => Promise<Response>;

/** Statuses a Response may not carry a body with. */
const NO_BODY = new Set([204, 205, 304]);

/**
 * The answer as a Response; null for a status there is no Response for (outside 200 to 599). Thrown
 * inside the callback of `request`, that would end the whole server.
 */
const responseOf = (incoming: IncomingMessage): Response | null => {
  const status = incoming.statusCode ?? 502;
  if (status < 200 || status > 599) return null;
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    for (const one of [value ?? []].flat()) headers.append(name, one);
  }
  if (NO_BODY.has(status)) incoming.resume();
  const body = NO_BODY.has(status) ? null : (Readable.toWeb(incoming) as unknown as ReadableStream);
  return new Response(body, { status, headers });
};

export const pinnedGet =
  (address: string): Get =>
  (url, { headers, signal }) =>
    new Promise((resolve, reject) => {
      const family = isIP(address);
      const lookup: LookupFunction = (_host, options, callback) =>
        options.all ? callback(null, [{ address, family }]) : callback(null, address, family);
      const outgoing = request(url, { headers, signal, lookup }, (incoming) => {
        const response = responseOf(incoming);
        if (response) return resolve(response);
        incoming.destroy();
        reject(new Error(`Status ${incoming.statusCode}`));
      });
      // An answer that changes the protocol (101) never reaches the callback above.
      outgoing.on("upgrade", (_answer, socket) => {
        socket.destroy();
        reject(new Error("Status 101"));
      });
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      outgoing.on("error", reject);
      outgoing.end();
    });
