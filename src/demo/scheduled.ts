/**
 * „Geplant“ in der Demo: die Routen des Servers (server/scheduled/routes.ts) im Browser, und was
 * dessen Takt tut (server/scheduled/mover.ts): eine verschickte Mail nach „Gesendet“ bringen.
 */
import { Hono } from "hono";
import { memoryScheduledStore } from "../../server/scheduled/memory-store";
import { createScheduledMover } from "../../server/scheduled/mover";
import { createScheduledRoutes } from "../../server/scheduled/routes";
import { callOf, infoOf } from "./snooze";
import { type Store, visibleAccounts } from "./store";

export const createScheduled = (store: Store) => {
  const times = memoryScheduledStore();
  const mover = createScheduledMover({
    store: {
      ...times,
      // Fremdes bleibt fällig, bis jemand angemeldet ist, der es sieht, wie beim Server.
      due: async (now) => {
        const mine = new Set(visibleAccounts(store).map((account) => account.id));
        return (await times.due(now)).filter((mail) => mine.has(mail.accountId));
      },
    },
    sessionsFor: async (userId) => [{ sessionId: "demo", userId }],
    jmapFor: async () => ({ call: callOf(store) }),
  });
  const routes = createScheduledRoutes({
    store: times,
    infoOf: async () => infoOf(store),
    userOf: async () => "demo",
  });
  return { routes: new Hono().route("/api/scheduled", routes), tick: mover.tick };
};

export const isScheduledPath = (path: string) => path.startsWith("/api/scheduled");
