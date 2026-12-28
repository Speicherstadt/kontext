/**
 * The live connection: every open app holds one (Server-Sent Events, /api/live) and hears what
 * changed for its person – new chat messages, someone typing, tasks of their mailboxes, calls, what
 * they share. The hub only keeps who is connected; each event names who may hear it.
 */
import type { CallEvent } from "../calls/calls";
import type { ChatEvent, Publisher, Viewer } from "../chat/chat";
import type { PhoneEvent } from "../model/phone";
import type { PresenceEvent } from "../model/presence";
import type { MailReadersEvent } from "./mail-readers";

/** Shared data in Kontext's database that changed (shared-data.ts): only what, never the content. */
export type SharedDataEvent =
  | { type: "categories" | "snippets" | "snoozes"; accountId: string }
  | { type: "photos" | "logos" };

/** Everything the apps hear; the modules that send name their own part (ChatEvent, CallEvent, PhoneEvent). */
export type LiveEvent =
  | ChatEvent
  | CallEvent
  | PhoneEvent
  | SharedDataEvent
  | MailReadersEvent
  | PresenceEvent
  | { type: "tasks"; accountId: string };

/** Who the person is and what they can open by now, null when that cannot be told. */
type ViewerNow = () => Promise<Viewer | null>;

type Listener = { viewer: Viewer; send: (event: LiveEvent) => void; viewerNow: ViewerNow };

export type Hub = Publisher<LiveEvent> & {
  /** Everyone with at least one open connection. */
  online(): string[];
  /** Adds a connection; the function it returns removes it again. */
  subscribe(viewer: Viewer, send: (event: LiveEvent) => void, viewerNow?: ViewerNow): () => void;
  /**
   * Like `publish`, but asks each connection's access once more before it hears the event: a
   * connection lives for minutes, and who left the mailbox since must not learn that something
   * happened in it.
   */
  publishChecked(event: LiveEvent, to: (viewer: Viewer) => boolean): Promise<void>;
};

export const createHub = (): Hub => {
  const listeners = new Set<Listener>();
  const online = () => [...new Set([...listeners].map((listener) => listener.viewer.me))];
  const sendTo = (listener: Listener, event: LiveEvent) => {
    try {
      listener.send(event);
    } catch {
      // A connection that just closed; its own cleanup removes it.
    }
  };
  const publish = (event: LiveEvent, to: (viewer: Viewer) => boolean) => {
    for (const listener of listeners) if (to(listener.viewer)) sendTo(listener, event);
  };
  const announce = (before: string[]) => {
    const now = online();
    if (now.length !== before.length) publish({ type: "presence", online: now }, () => true);
  };
  return {
    subscribe: (viewer, send, viewerNow = async () => viewer) => {
      const before = online();
      const listener = { viewer, send, viewerNow };
      listeners.add(listener);
      announce(before);
      return () => {
        const before = online();
        listeners.delete(listener);
        announce(before);
      };
    },
    publish,
    publishChecked: async (event, to) => {
      const asked = [...listeners].filter((listener) => to(listener.viewer));
      await Promise.all(
        asked.map(async (listener) => {
          const now = await listener.viewerNow().catch(() => null);
          if (now && to(now)) sendTo(listener, event);
        }),
      );
    },
    online,
  };
};
