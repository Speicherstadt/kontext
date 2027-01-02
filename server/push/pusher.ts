/**
 * Sends a notification to every browser of some people. A subscription the push service no
 * longer knows (404, 410: permission withdrawn, app removed) is forgotten.
 *
 * Every push is a notification someone waits for, so it goes with high urgency: Android holds back
 * pushes of normal urgency while the phone dozes and delivers them hours later, when what they
 * tell of is long done (RFC 8030 §5.3; FCM maps "high" to high priority).
 */
import type { PushStore } from "./store";
import { type PushTarget, sendPush, type VapidKeys } from "./webpush";

/** What the service worker shows (src/sw/service-worker.ts). */
export type Notice = { title: string; body: string; url: string; tag: string };

/** `ttl`: seconds the push service keeps it for a browser it cannot reach (default 24 h). */
export type NotifyOptions = { ttl?: number };

export type Pusher = {
  notify: (memberIds: string[], notice: Notice, options?: NotifyOptions) => Promise<void>;
};

export const createPusher = ({
  store,
  keys,
  subject,
  send = sendPush,
  forgotten = () => undefined,
}: {
  store: PushStore;
  keys: VapidKeys;
  /** How the push services can reach the operator: the server's https address. */
  subject: string;
  send?: (
    target: PushTarget,
    message: Notice,
    keys: VapidKeys,
    subject: string,
    options: { ttl?: number; urgency?: "normal" | "high" },
  ) => Promise<{ status: number }>;
  /** Runs after a browser was forgotten: nobody is reached there any more. */
  forgotten?: () => void;
}): Pusher => ({
  notify: async (memberIds, notice, options) => {
    const targets = await store.targetsOf([...new Set(memberIds)]);
    await Promise.all(
      targets.map(async (target) => {
        try {
          const { status } = await send(target, notice, keys, subject, {
            urgency: "high",
            ...options,
          });
          if (status !== 404 && status !== 410) return;
          await store.remove(target.endpoint);
          forgotten();
        } catch {
          // Unreachable for now; the next message tries again.
        }
      }),
    );
  },
});
