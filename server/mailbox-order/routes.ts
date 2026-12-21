/**
 * /api/mailbox-order: in welcher Reihenfolge jemand die anderen Postfächer sieht (info@,
 * rechnung@ …), je Person und damit auf allen Geräten gleich. JMAP kennt für Konten keine
 * Reihenfolge (RFC 8620 §2), deshalb liegt sie hier. Das eigene Postfach steht immer oben.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { SessionAccount } from "../categories/routes";
import type { MailboxOrderStore } from "./store";

const orderSchema = z.object({ accountIds: z.array(z.string().min(1).max(64)).max(1000) });

export type MailboxOrderDeps = {
  store: MailboxOrderStore;
  accountsOf: (request: Request) => Promise<SessionAccount[] | null>;
};

export const createMailboxOrderRoutes = ({ store, accountsOf }: MailboxOrderDeps) => {
  const app = new Hono<{ Variables: { me: string; others: Set<string> } }>();
  app.use(async (c, next) => {
    const accounts = await accountsOf(c.req.raw);
    const me = accounts?.find((account) => account.isPersonal)?.id;
    if (!accounts || !me) return c.json({ error: "Nicht angemeldet" }, 401);
    c.set("me", me);
    c.set(
      "others",
      new Set(accounts.filter((account) => !account.isPersonal).map((account) => account.id)),
    );
    await next();
  });

  app.get("/", async (c) => c.json({ accountIds: await store.get(c.get("me")) }));

  app.put("/", async (c) => {
    const parsed = orderSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Diese Reihenfolge gibt es nicht." }, 400);
    // Nur Postfächer, die die Person öffnen kann, jedes einmal.
    const accountIds = [...new Set(parsed.data.accountIds)].filter((id) => c.get("others").has(id));
    await store.set(c.get("me"), accountIds);
    return c.json({ accountIds });
  });

  return app;
};
