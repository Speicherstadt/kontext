/**
 * /api/scheduled: die Sendezeiten der geplanten Mails eines Postfachs, für alle, die
 * „Geplant“ dort sehen. Stalwart nennt sie über `EmailSubmission` nur Mitgliedern; Vertretungen und wer nur liest,
 * erfahren sie von hier.
 */
import { Hono } from "hono";
import type { SessionInfo } from "../session-info";
import type { SnoozeStore } from "../snooze/store";
import { scheduledSchema, validSendAt } from "./scheduled";
import type { ScheduledStore } from "./store";

export type ScheduledDeps = {
  store: ScheduledStore;
  infoOf: (request: Request) => Promise<SessionInfo | null>;
  userOf: SnoozeStore["userOf"];
  now?: () => Date;
};

export const createScheduledRoutes = ({
  store,
  infoOf,
  userOf,
  now = () => new Date(),
}: ScheduledDeps) => {
  const app = new Hono<{ Variables: { info: SessionInfo } }>();
  app.use(async (c, next) => {
    const info = await infoOf(c.req.raw);
    if (!info) return c.json({ error: "Nicht angemeldet" }, 401);
    c.set("info", info);
    await next();
  });
  const account = (info: SessionInfo, id: string) =>
    info.accounts.find((candidate) => candidate.id === id);

  app.get("/", async (c) => {
    const accountId = c.req.query("accountId") ?? "";
    const target = account(c.get("info"), accountId);
    // Wem nur einzelne andere Ordner freigegeben sind, der erfährt auch die Zeiten nicht.
    if (!target || target.hidesScheduled) return c.json({ scheduled: [] });
    return c.json({ scheduled: await store.list(accountId) });
  });

  app.put("/", async (c) => {
    const parsed = scheduledSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Angaben unvollständig." }, 400);
    const info = c.get("info");
    const target = account(info, parsed.data.accountId);
    if (!target || target.isReadOnly) {
      return c.json({ error: "Dieses Postfach ist nur zum Lesen." }, 403);
    }
    if (!validSendAt(new Date(parsed.data.sendAt), now())) {
      return c.json({ error: "Der Zeitpunkt liegt nicht in der Zukunft." }, 400);
    }
    const userId = await userOf(info.sessionId);
    if (!userId) return c.json({ error: "Nicht angemeldet" }, 401);
    await store.put(parsed.data, userId);
    return c.json({ ok: true });
  });

  return app;
};
