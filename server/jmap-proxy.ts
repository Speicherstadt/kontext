/**
 * The pass-through of JMAP to Stalwart: it adds the session's Stalwart token, so the browser never
 * holds one.
 */

import type { Auth, Grants } from "./auth";
import { clientIpOf } from "./client-ip";
import type { Env } from "./env";
import { hardenDownload, isDownload, showInTab } from "./headers";
import { lockedResponse } from "./second-step-duty/middleware";
import type { SecondStepGate } from "./second-step-gate/gate";
import { tokenOrUnavailable, unavailable } from "./stalwart-away";

/**
 * Request headers that go on to Stalwart; cookies and the browser's own auth stay here. Range lets
 * the attachment check fetch only the first bytes of a download (Stalwart answers 206).
 */
const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "content-type",
  "content-length",
  "last-event-id",
  "accept-language",
  "range",
];
/** Response headers that come back; hop-by-hop headers are dropped. */
const DROPPED_RESPONSE_HEADERS = [
  "connection",
  "keep-alive",
  "transfer-encoding",
  "set-cookie",
  "www-authenticate",
];

/**
 * Stalwart's event stream with a comment ahead: Bun sends the headers of an answer with its first
 * bytes (measured with 1.4.5), and a quiet mailbox has none until the first ping. Without them the app does not know that
 * it is connected and does not catch up on what it missed.
 */
const startAtOnce = (events: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> =>
  events.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      start: (controller) => controller.enqueue(new TextEncoder().encode(": connected\n\n")),
    }),
  );

export const createJmapProxy =
  (
    env: Env,
    auth: Auth,
    grants: Grants,
    gate: Pick<SecondStepGate, "awaitsSetup">,
    /** Runs after a session ended because Stalwart no longer accepts it. */
    sessionEnded: () => void = () => undefined,
  ) =>
  async (request: Request): Promise<Response> => {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) return Response.json({ error: "Nicht angemeldet" }, { status: 401 });
    const token = await tokenOrUnavailable(grants, session.session.id);
    if (token === "unavailable") return unavailable();
    // Der Stichtag für die zweite Stufe kann kommen, während die Anfrage schon hinter der Sperre ist
    // (second-step-duty/middleware.ts): Zur Einrichtung braucht die Person ihre Sitzung noch.
    const lockedMeanwhile = () => lockedResponse(gate, session.session.id, request);
    const signOut = async () => {
      await auth.api.revokeSession({
        headers: request.headers,
        body: { token: session.session.token },
      });
      sessionEnded();
      return Response.json({ error: "Anmeldung abgelaufen" }, { status: 401 });
    };
    if (!token) return (await lockedMeanwhile()) ?? signOut();

    const url = new URL(request.url);
    const headers = new Headers({ authorization: `Bearer ${token}` });
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const forwardedFor = clientIpOf(request);
    if (forwardedFor) headers.set("x-forwarded-for", forwardedFor);

    const upstream = await fetch(`${env.STALWART_URL}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
      signal: request.signal,
    });
    // A token Stalwart refuses before it runs out stays refused (Stalwart no longer knows the
    // grant). Passed on with every request of the app, each refusal counts as a failed sign-in
    // from the person's address (X-Forwarded-For) until Stalwart bans it; the session ends instead.
    if (upstream.status === 401) {
      const locked = await lockedMeanwhile();
      if (locked) return locked;
      await grants.forget(session.session.id);
      return signOut();
    }
    const responseHeaders = new Headers(upstream.headers);
    for (const name of DROPPED_RESPONSE_HEADERS) responseHeaders.delete(name);
    if (isDownload(url.pathname)) {
      hardenDownload(responseHeaders);
      showInTab(responseHeaders, url);
    }
    responseHeaders.set("cache-control", responseHeaders.get("cache-control") ?? "no-store");
    const isEventStream = responseHeaders.get("content-type")?.startsWith("text/event-stream");
    const body = isEventStream && upstream.body ? startAtOnce(upstream.body) : upstream.body;
    return new Response(body, { status: upstream.status, headers: responseHeaders });
  };
