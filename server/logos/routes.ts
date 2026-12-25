/**
 * /api/logos: die Logos der Absender-Domains. Die App nennt beim Laden alle Domains, die sie kennt
 * (src/lib/sender-logo.ts), nicht die der Mail, die jemand gerade ansieht. Was der Server noch nicht
 * hat, holt er danach; die Apps erfahren es über die Live-Verbindung.
 */
import { Hono } from "hono";
import { z } from "zod";
import { logoDomain, MAX_LOGO_DOMAINS } from "../../src/lib/sender-logo";
import { limitBody } from "../body-limit";
import type { SessionAccount } from "../categories/routes";
import type { LogoRunner } from "./runner";
import type { LogoStore } from "./store";

const askSchema = z.object({ domains: z.array(z.string().max(253)).max(MAX_LOGO_DOMAINS) });
/** Alle Domains in ihrer größten Länge. */
const MAX_BODY = MAX_LOGO_DOMAINS * 260;

export const createLogoRoutes = ({
  store,
  runner,
  accountsOf,
}: {
  store: LogoStore;
  runner: Pick<LogoRunner, "wake">;
  accountsOf: (request: Request) => Promise<SessionAccount[] | null>;
}) => {
  const app = new Hono();
  app.use(async (c, next) => {
    if (!(await accountsOf(c.req.raw))) return c.json({ error: "Nicht angemeldet" }, 401);
    await next();
  });

  app.post("/", limitBody(MAX_BODY), async (c) => {
    const body = askSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Angaben unvollständig." }, 400);
    if (!(await store.enabled())) return c.json({ logos: {} });
    // Nur, was selbst eine registrierte Domain ist: Der Server fragt keine beliebigen Hosts ab.
    const domains = [...new Set(body.data.domains)].filter(
      (domain) => logoDomain(domain) === domain,
    );
    await store.ask(domains);
    void runner.wake();
    return c.json({ logos: await store.versions(domains) });
  });

  app.get("/:domain", async (c) => {
    const logo = (await store.enabled()) ? await store.read(c.req.param("domain")) : null;
    if (!logo) return c.json({ error: "Kein Logo" }, 404);
    return new Response(Buffer.from(logo.image), {
      headers: {
        "content-type": logo.type,
        // Die Datei kommt von einer fremden Website: Direkt geöffnet darf sie nichts als ein Bild sein.
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox",
        // Die App fragt mit `?v=<Stand>`; ein neues Logo hat eine neue Adresse.
        "cache-control": "private, max-age=31536000, immutable",
      },
    });
  });

  return app;
};
