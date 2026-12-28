/**
 * The demo's stand-in for the Kontext server and Stalwart behind it: takes the app's requests to
 * /jmap and /api and answers them from the store in the browser.
 */
import { handleApi } from "./api";
import { handleRequest, sessionOf } from "./jmap";
import { createPhone, handlePhone } from "./phone";
import { createDemoPresence, handlePresence } from "./presence";
import { rawMessage } from "./raw-message";
import { json } from "./respond";
import { createScheduled, isScheduledPath } from "./scheduled";
import { releaseDue } from "./sending";
import { createSnoozes, isSnoozePath } from "./snooze";
import { newId, type Store } from "./store";
import { createTeamRoutes, isTeamPath } from "./team";

/** Whom to tell of a change: the open push streams (RFC 8620 §7.3). */
type Listeners = Set<(state: string) => void>;

/** A push stream that stays open and sends a StateChange after every change. */
const eventSource = (store: Store, listeners: Listeners, signal: AbortSignal | null) => {
  const encoder = new TextEncoder();
  // let: lebt so lange wie der Strom; `start` legt ihn mit dem Controller an, Abbruch und `cancel`
  // nehmen genau ihn wieder aus `listeners`.
  let listener: ((state: string) => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => {
      listener = (state) => {
        const changed = Object.fromEntries(
          store.accounts.map((account) => [account.id, { Email: state, Mailbox: state }]),
        );
        const data = JSON.stringify({ "@type": "StateChange", changed });
        controller.enqueue(encoder.encode(`event: state\ndata: ${data}\n\n`));
      };
      listeners.add(listener);
      signal?.addEventListener("abort", () => {
        if (listener) listeners.delete(listener);
        controller.close();
      });
    },
    cancel: () => {
      if (listener) listeners.delete(listener);
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream" } });
};

const upload = async (store: Store, request: Request) => {
  const blob = await request.blob();
  const blobId = newId(store, "blob-upload-");
  const type = request.headers.get("content-type") ?? "application/octet-stream";
  store.blobs.set(blobId, new Blob([blob], { type }));
  return json({ blobId, type, size: blob.size });
};

/** A blob in the store, or a mail's own (the seed's mails have none stored, raw-message.ts). */
const blobOf = async (store: Store, blobId: string): Promise<Blob | undefined> => {
  const stored = store.blobs.get(blobId);
  if (stored) return stored;
  const email = [...store.emails.values()].find((candidate) => candidate.blobId === blobId);
  return email ? rawMessage(store, email) : undefined;
};

const download = async (store: Store, path: string) => {
  const [, , , , blobId] = path.split("/");
  const blob = await blobOf(store, decodeURIComponent(blobId ?? ""));
  return blob
    ? new Response(blob, { headers: { "content-type": blob.type } })
    : json({ type: "notFound" }, 404);
};

/** How often held mails are looked at: "Rückgängig" holds a few seconds. */
const RELEASE_MS = 1000;

export const createDemoServer = (store: Store, origin: string) => {
  const team = createTeamRoutes(store);
  const snoozes = createSnoozes(store);
  const scheduled = createScheduled(store);
  const phone = createPhone();
  const statuses = createDemoPresence();
  const listeners: Listeners = new Set();
  const notify = (before: number) => {
    if (store.state === before) return;
    for (const listener of listeners) listener(String(store.state));
  };
  setInterval(() => {
    const before = store.state;
    releaseDue(store);
    notify(before);
  }, RELEASE_MS);
  // One round after the other, never two at once: the next is planned when this one is done.
  const bringBackDue = async () => {
    const before = store.state;
    try {
      // Erst nach „Gesendet“, dann „Erinnern, wenn keine Antwort kommt“ (server/snooze/follow-up.ts).
      await scheduled.tick();
      await snoozes.bringBackDue();
    } catch (error) {
      console.warn(`[demo] Wiedervorlage: ${(error as Error).message}`);
    }
    notify(before);
    setTimeout(bringBackDue, RELEASE_MS);
  };
  setTimeout(bringBackDue, RELEASE_MS);

  const jmap = async (request: Request, path: string): Promise<Response> => {
    if (!store.user) return json({ type: "unauthorized" }, 401);
    if (path === "/jmap/session") return json(sessionOf(store, origin));
    if (path.startsWith("/jmap/eventsource")) return eventSource(store, listeners, request.signal);
    if (path.startsWith("/jmap/download/")) return download(store, path);
    if (path.startsWith("/jmap/upload/")) return upload(store, request);
    const before = store.state;
    const response = json(await handleRequest(store, await request.json()));
    notify(before);
    return response;
  };

  /** Answers a request to /jmap or /api; anything else is not the demo's. */
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url);
    if (url.origin !== origin) return null;
    if (url.pathname.startsWith("/jmap")) return jmap(request, url.pathname);
    if (isTeamPath(url.pathname)) return team.fetch(request);
    if (isSnoozePath(url.pathname)) return snoozes.routes.fetch(request);
    if (isScheduledPath(url.pathname)) return scheduled.routes.fetch(request);
    if (url.pathname.startsWith("/api/phone")) {
      const answer = await handlePhone(store, phone, request, url.pathname);
      if (answer) return answer;
    }
    const presence = await handlePresence(store, statuses, request, url.pathname);
    if (presence) return presence;
    if (url.pathname.startsWith("/api/")) return handleApi(store, request, url);
    return null;
  };
};
