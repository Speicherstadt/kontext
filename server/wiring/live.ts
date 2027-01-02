/** The live connection of the open apps (server-sent events). */
import type { Hono } from "hono";
import { viewerOf } from "../chat/routes";
import type { Hub } from "../live/hub";
import { createLiveRoutes } from "../live/routes";
import type { createSessionInfo } from "../session-info";

export const mountLive = (
  app: Hono,
  hub: Hub,
  session: ReturnType<typeof createSessionInfo>,
): void => {
  app.route(
    "/api/live",
    createLiveRoutes({
      hub,
      viewerOf: async (request) => {
        const accounts = await session.accountsOf(request);
        return accounts && viewerOf(accounts);
      },
    }),
  );
};
