/**
 * Push of state changes (RFC 8620 §7.3). The browser's EventSource cannot send an Authorization
 * header, so the event stream is read with the client's fetch. Reconnects with a growing delay.
 * Stalwart tells only of changes after the stream is up (crates/jmap/src/api/event_source.rs), so `onConnected`
 * lets the app catch up on what happened before – on the first connect and after every drop. It
 * runs twice: when the answer arrives and once more a little later, as a change in the moment
 * between the answer and Stalwart listening for this stream is told to nobody.
 */
import { parseEvents } from "../../server/jmap";
import { fillTemplate, type JmapClient } from "./client";

export { parseEvents };

export type StateChange = Record<string, Record<string, string>>;

/** When the second catch-up after connecting runs. */
export const CATCH_UP_AGAIN_MS = 2000;

/**
 * Seconds between Stalwart's pings on a quiet stream. Below a minute: since 2.11.6 Caddy closes a
 * connection that wrote nothing for a minute (`write_idle`, caddyserver/caddy release notes).
 */
export const PING_SECONDS = 50;

export const subscribeToChanges = (
  client: JmapClient,
  onChange: (changed: StateChange) => void,
  onConnected: () => void = () => undefined,
): (() => void) => {
  const controller = new AbortController();
  // let: lebt über die Verbindungen des Abos hinweg; wächst mit jedem Fehlschlag, zurück auf 1 s,
  // sobald eine Verbindung steht.
  let delay = 1000;

  const connect = async (): Promise<void> => {
    const { eventSourceUrl } = await client.getSession();
    const url = fillTemplate(eventSourceUrl, {
      types: "*",
      closeafter: "no",
      ping: String(PING_SECONDS),
    });
    // Über den Client: Steht die App nur offen, ist das hier ihre einzige Anfrage, und an der Antwort
    // merkt sie, dass die Sitzung endete oder ab dem Stichtag eine zweite Stufe braucht.
    const response = await client.fetch(url, {
      headers: { ...client.authHeaders, accept: "text/event-stream" },
      // Every tab asks the same address: through the HTTP cache Chrome lets the second wait until
      // the first has its answer, and what is told meanwhile is lost to it.
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok || !response.body) throw new Error(`Push ${response.status}`);
    delay = 1000;
    onConnected();
    const again = setTimeout(onConnected, CATCH_UP_AGAIN_MS);
    controller.signal.addEventListener("abort", () => clearTimeout(again), { once: true });
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    // let: ein angefangenes Ereignis zwischen zwei Stücken des Stroms; eine Aufrufkette je Stück
    // statt der Schleife hielte bei einem langen Abo immer mehr Speicher.
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      const parsed = parseEvents(buffer + value);
      buffer = parsed.rest;
      for (const event of parsed.events) {
        if (event.type !== "state") continue;
        try {
          const { changed } = JSON.parse(event.data) as { changed: StateChange };
          onChange(changed);
        } catch {
          // ignore malformed events
        }
      }
    }
  };

  const loop = async (): Promise<void> => {
    while (!controller.signal.aborted) {
      try {
        await connect();
      } catch {
        // network error or server restart: retry below
      }
      if (controller.signal.aborted) return;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 30_000);
    }
  };

  void loop();
  return () => controller.abort();
};
