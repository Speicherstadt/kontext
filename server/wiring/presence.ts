/** Presence: who is online, whose phone gets notifications, and the status people chose. */
import type { Hono } from "hono";
import { viewerOf } from "../chat/routes";
import type { Db } from "../db";
import type { Hub } from "../live/hub";
import { createPresenceRoutes } from "../presence/routes";
import { createPresence } from "../presence/service";
import { createPresenceStore } from "../presence/store";
import type { SecondStepGate } from "../second-step-gate/gate";
import type { createSessionInfo } from "../session-info";

export const mountPresence = (
  app: Hono,
  deps: {
    db: Db;
    hub: Hub;
    gate: SecondStepGate;
    session: ReturnType<typeof createSessionInfo>;
  },
) => {
  const presence = createPresence({
    store: createPresenceStore(deps.db, deps.gate.open),
    hub: deps.hub,
  });
  // A status set before a restart still runs out.
  void presence.watch().catch(() => undefined);
  app.route(
    "/api/presence",
    createPresenceRoutes({
      presence,
      viewerOf: async (request) => {
        const accounts = await deps.session.accountsOf(request);
        return accounts && viewerOf(accounts);
      },
    }),
  );
  return presence;
};
