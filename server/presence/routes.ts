/** /api/presence: who of the company can be reached, and one's own status. */
import { Hono } from "hono";
import type { Viewer } from "../chat/chat";
import { statusSchema } from "../model/presence";
import type { PresenceService } from "./service";

export type PresenceRouteDeps = {
  presence: Pick<PresenceService, "people" | "setStatus">;
  viewerOf: (request: Request) => Promise<Viewer | null>;
};

export const createPresenceRoutes = ({ presence, viewerOf }: PresenceRouteDeps) => {
  const app = new Hono<{ Variables: { me: string } }>();

  app.use(async (c, next) => {
    const viewer = await viewerOf(c.req.raw);
    if (!viewer) return c.json({ error: "Nicht angemeldet" }, 401);
    c.set("me", viewer.me);
    await next();
  });

  app.get("/", async (c) => c.json(await presence.people()));

  app.put("/status", async (c) => {
    const parsed = statusSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.json({ error: "Ungültig" }, 400);
    const { mode, until } = parsed.data;
    if (mode !== "available" && until && Date.parse(until) <= Date.now())
      return c.json({ error: "Das Ende ist schon vorbei" }, 400);
    await presence.setStatus({ memberId: c.get("me"), ...parsed.data });
    return c.body(null, 204);
  });

  return app;
};
