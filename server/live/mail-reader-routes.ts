/**
 * /api/mail-readers: melden, welche Mail eines gemeinsamen Postfachs man gerade offen hat oder
 * beantwortet, und der Stand für die eigenen Postfächer (mail-readers.ts). Bei jeder Meldung wird das
 * Recht am Postfach geprüft. Das eigene Postfach und ein freigegebenes persönliches (Vertretung)
 * nehmen keine an: Dort ginge es darum, wem man beim Lesen zusieht, nicht um doppelte Antworten.
 */
import { Hono } from "hono";
import { z } from "zod";
import type { SessionAccount } from "../categories/routes";
import type { MailReadersStore } from "./mail-readers";

export type MailReaderDeps = {
  readers: MailReadersStore;
  accountsOf: (request: Request) => Promise<SessionAccount[] | null>;
  /** Ob das Konto ein gemeinsames Postfach (Gruppe) ist, wie es Stalwart der Person sagt. */
  isGroup: (request: Request, accountId: string) => Promise<boolean>;
};

const id = z.string().min(1).max(100);
const reportSchema = z.object({
  tab: id,
  mail: z
    .object({ accountId: id, emailId: id, threadId: id, state: z.enum(["open", "reply"]) })
    .nullable(),
});

export const createMailReaderRoutes = ({ readers, accountsOf, isGroup }: MailReaderDeps) => {
  const app = new Hono();

  app.get("/", async (c) => {
    const accounts = await accountsOf(c.req.raw);
    if (!accounts) return c.json({ error: "Nicht angemeldet" }, 401);
    return c.json({ accounts: readers.of(accounts.map((account) => account.id)) });
  });

  app.post("/", async (c) => {
    const accounts = await accountsOf(c.req.raw);
    const me = accounts?.find((account) => account.isPersonal)?.id;
    if (!accounts || !me) return c.json({ error: "Nicht angemeldet" }, 401);
    const body = reportSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Ungültige Meldung" }, 400);
    const { tab, mail } = body.data;
    const allowed =
      !mail ||
      (accounts.some((account) => account.id === mail.accountId && !account.isPersonal) &&
        (await isGroup(c.req.raw, mail.accountId)));
    // Auch abgelehnt endet, was dieses Fenster zuletzt gemeldet hat: Das Recht kann weg sein.
    readers.report(me, tab, allowed ? mail : null);
    return allowed ? c.json({ ok: true }) : c.json({ error: "Unbekanntes Postfach" }, 404);
  });

  return app;
};
