/**
 * /api/categories: the categories of every mail account the signed-in person can open, and
 * changing those of one. Who may open which account is Stalwart's JMAP session of that person;
 * read-only accounts can be looked at, not changed.
 */
import { Hono } from "hono";
import { applyCategoryChanges, CATEGORIES_FULL, categoryChangesSchema } from "./changes";
import type { CategoryStore } from "./store";

/** An account of the JMAP session; `name` is its address (info@…), when known. */
export type SessionAccount = {
  id: string;
  isReadOnly: boolean;
  isPersonal: boolean;
  name?: string;
  /** Der Ordner „Geplant“ ist nicht freigegeben oder fehlt; nur gesetzt, wer kein Mitglied ist. */
  hidesScheduled?: boolean;
};

export type CategoryDeps = {
  store: CategoryStore;
  /** The accounts in the person's JMAP session, or null when nobody is signed in. */
  accountsOf: (request: Request) => Promise<SessionAccount[] | null>;
};

export const createCategoryRoutes = ({ store, accountsOf }: CategoryDeps) => {
  const app = new Hono();

  app.get("/", async (c) => {
    const accounts = await accountsOf(c.req.raw);
    if (!accounts) return c.json({ error: "Nicht angemeldet" }, 401);
    return c.json(await store.list(accounts.map((account) => account.id)));
  });

  app.patch("/:accountId", async (c) => {
    const accounts = await accountsOf(c.req.raw);
    if (!accounts) return c.json({ error: "Nicht angemeldet" }, 401);
    const account = accounts.find((candidate) => candidate.id === c.req.param("accountId"));
    if (!account) return c.json({ error: "Unbekanntes Postfach" }, 404);
    if (account.isReadOnly) return c.json({ error: "Dieses Postfach ist nur zum Lesen." }, 403);
    const parsed = categoryChangesSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Angaben unvollständig." }, 400);
    const saved = await store.update(account.id, (current) =>
      applyCategoryChanges(current, parsed.data),
    );
    if (!saved) return c.json({ error: CATEGORIES_FULL }, 400);
    return c.json({ ok: true });
  });

  return app;
};
