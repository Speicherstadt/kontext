/**
 * Presence at run time: tells every open app who chose which status and whose phone gets
 * notifications, and notices when a status runs out. Who is online, the hub tells by itself.
 */
import type { Publisher } from "../chat/chat";
import {
  currentStatuses,
  type People,
  type PersonStatus,
  type PresenceEvent,
} from "../model/presence";
import type { PresenceStore } from "./store";

/** Timers do not reach as far as a long absence: it is waited for in steps. */
const LONGEST_WAIT_MS = 6 * 3_600_000;

export type PresenceDeps = {
  store: PresenceStore;
  hub: Publisher<PresenceEvent> & { online: () => string[] };
  now?: () => Date;
};

/** The telephony, when there is one (server/phone). */
type Phone = {
  onCall: () => Promise<string[]>;
  /** Someone chose another status, or one ran out: their desk phone falls silent or rings again. */
  statusesChanged: () => void;
};

export const createPresence = ({ store, hub, now = () => new Date() }: PresenceDeps) => {
  // let: die Telefonie meldet sich an, wenn sie startet; ohne sie telefoniert niemand
  let phone: Phone | null = null;
  const statuses = async () => currentStatuses(await store.statuses(), now());
  const known = async (): Promise<Omit<People, "online">> => {
    const [chosen, onMobile, onCall] = await Promise.all([
      statuses(),
      store.onMobile(now()),
      phone?.onCall() ?? [],
    ]);
    return { statuses: chosen, onMobile, onCall };
  };

  /** Everyone hears how it is now: a status, a call, a phone added or removed. */
  const publish = async () => hub.publish({ type: "people", ...(await known()) }, () => true);

  // let: der Timer lebt über die Änderungen hinweg, jede neue ersetzt ihn
  let timer: ReturnType<typeof setTimeout> | null = null;

  /** Waits for the next status to run out; from the database, so a restart is covered too. */
  const watch = async () => {
    const ends = (await statuses()).flatMap(({ until }) =>
      until ? [Date.parse(until) - now().getTime()] : [],
    );
    if (timer) clearTimeout(timer);
    timer = ends.length
      ? setTimeout(() => void changed().catch(() => undefined), Math.min(...ends, LONGEST_WAIT_MS))
      : null;
    timer?.unref?.();
  };

  const changed = async () => {
    await publish();
    phone?.statusesChanged();
    await watch();
  };

  return {
    /** Everything the app shows of the others. */
    people: async (): Promise<People> => ({ online: hub.online(), ...(await known()) }),
    statuses,
    setStatus: async (status: PersonStatus) => {
      await store.setStatus(status, now());
      await changed();
    },
    publish,
    watch,
    connectPhone: (connected: Phone) => {
      phone = connected;
    },
  };
};

export type PresenceService = ReturnType<typeof createPresence>;
