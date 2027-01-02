/**
 * Hinweis „Extern“: whether Kontext marks mail from outside and asks before sending outside, and
 * which partner domains count as inside. The switch is a company_setting, the partner domains a
 * table of their own (one row each), as are the trusted domains: outside, but no lookalike of an
 * own or a partner domain (#448, src/lib/lookalike.ts). Everyone signed in reads it with the
 * company's own domains (their mail app needs them); only the Firmenverwaltung changes it.
 */
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { isDomain, normalDomain } from "../../src/lib/external-hint";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { bad, bodyOf, type CompanyDeps, type Env } from "./context";

export type ExternalHintSettings = {
  enabled: boolean;
  /** The partner domains; they count as inside. */
  partners: string[];
};

/** What the app reads (`readExternalHint`). */
export type ExternalHint = ExternalHintSettings & {
  /** Outside, but no lookalike once their sender is confirmed (#448, src/lib/sender-check.ts `trustedFor`). */
  trusted: string[];
  /** The company's own mail domains. */
  domains: string[];
};

export type ExternalHintStore = {
  read: () => Promise<Omit<ExternalHint, "domains">>;
  save: (settings: ExternalHintSettings) => Promise<void>;
  /** The trusted domains as a whole (the Firmenverwaltung's list). */
  saveTrusted: (domains: string[]) => Promise<void>;
  /** One more trusted domain (from the warning in the reading pane); kept once. */
  trust: (domain: string) => Promise<void>;
};

const ENABLED = "externalHint";

export const createExternalHintStore = (db: Db): ExternalHintStore => ({
  read: async () => {
    const [[setting], partners, trusted] = await Promise.all([
      db.select().from(schema.companySetting).where(eq(schema.companySetting.key, ENABLED)),
      db.select().from(schema.partnerDomain).orderBy(schema.partnerDomain.domain),
      db.select().from(schema.trustedDomain).orderBy(schema.trustedDomain.domain),
    ]);
    return {
      enabled: setting?.value === "on",
      partners: partners.map((row) => row.domain),
      trusted: trusted.map((row) => row.domain),
    };
  },
  save: async ({ enabled, partners }) => {
    const now = new Date();
    const setting = { key: ENABLED, value: enabled ? "on" : "off", updatedAt: now };
    // Both at once: a reader never sees the switch of one save with the domains of another.
    db.transaction((tx) => {
      tx.insert(schema.companySetting)
        .values(setting)
        .onConflictDoUpdate({ target: schema.companySetting.key, set: setting })
        .run();
      tx.delete(schema.partnerDomain).run();
      if (partners.length)
        tx.insert(schema.partnerDomain)
          .values(partners.map((domain) => ({ domain, createdAt: now })))
          .run();
    });
  },
  saveTrusted: async (domains) => {
    const now = new Date();
    db.transaction((tx) => {
      tx.delete(schema.trustedDomain).run();
      if (domains.length)
        tx.insert(schema.trustedDomain)
          .values(domains.map((domain) => ({ domain, createdAt: now })))
          .run();
    });
  },
  trust: async (domain) => {
    await db
      .insert(schema.trustedDomain)
      .values({ domain, createdAt: new Date() })
      .onConflictDoNothing();
  },
});

const settingsSchema = z.object({
  enabled: z.boolean(),
  partners: z.array(z.string().max(253)).max(200),
});

const trustedSchema = z.object({ domains: z.array(z.string().max(253)).max(200) });
const trustSchema = z.object({ domain: z.string().max(253) });

/** Each domain once, as people type it normalized and sorted; the ones that are none apart. */
const domainList = (texts: string[]) => {
  const domains = [...new Set(texts.map(normalDomain))].sort();
  return { domains, invalid: domains.filter((domain) => !isDomain(domain)) };
};

/** For everyone signed in: the switch and the domains that count as inside. */
export const readExternalHint =
  (deps: CompanyDeps) =>
  async (request: Request): Promise<ExternalHint | null> => {
    if (!(await deps.currentEmail(request))) return null;
    const [settings, domains] = await Promise.all([
      deps.externalHint.read(),
      deps.management.listDomains(),
    ]);
    return { ...settings, domains: domains.map((domain) => normalDomain(domain.name)) };
  };

/** The Firmenverwaltung's change; behind its check (routes.ts). */
export const externalHintRoutes = ({ externalHint }: CompanyDeps) => {
  const app = new Hono<Env>();
  app.put("/", async (c) => {
    const body = await bodyOf(c, settingsSchema);
    if (!body) return bad("Angaben unvollständig.");
    const { domains: partners, invalid } = domainList(body.partners);
    if (invalid.length) return bad(`Keine Domain: ${invalid.join(", ")}`);
    const settings = { enabled: body.enabled, partners };
    await externalHint.save(settings);
    return c.json(settings);
  });
  /** The list of trusted domains, replaced as a whole. */
  app.put("/trusted", async (c) => {
    const body = await bodyOf(c, trustedSchema);
    if (!body) return bad("Angaben unvollständig.");
    const { domains, invalid } = domainList(body.domains);
    if (invalid.length) return bad(`Keine Domain: ${invalid.join(", ")}`);
    await externalHint.saveTrusted(domains);
    return c.json({ trusted: domains });
  });
  /** One domain more, from the warning about a lookalike domain. */
  app.post("/trusted", async (c) => {
    const body = await bodyOf(c, trustSchema);
    if (!body) return bad("Angaben unvollständig.");
    const domain = normalDomain(body.domain);
    if (!isDomain(domain)) return bad(`Keine Domain: ${domain}`);
    await externalHint.trust(domain);
    return c.json({ trusted: (await externalHint.read()).trusted });
  });
  return app;
};
