/**
 * Die Logos der Absender-Domains in SQLite, eins je Domain für alle, und ob die Firma sie zeigt (ein
 * company_setting: aus, bis die Firmenverwaltung es einschaltet).
 */
import { and, count, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";
import type { LogoAnswer } from "./fetch-logo";
import type { Logo } from "./image";

const DAY = 86_400_000;
/** So oft sieht der Server nach einem neuen Logo, und so oft, ob es jetzt eins gibt. */
const [REFRESH_MS, RETRY_MS] = [30 * DAY, 7 * DAY];
/** So lange bleibt ein Logo, nach dem keine App mehr fragt. */
const KEEP_MS = 90 * DAY;
/** Mehr Domains merkt sich der Server nicht, damit die Datenbank nicht beliebig wächst. */
export const MAX_DOMAINS = 3000;

const SETTING = "senderLogos";

export type LogoStore = {
  /** Nur, wenn es jemand eingeschaltet hat; nie gesetzt oder nicht lesbar heißt aus. */
  enabled: () => Promise<boolean>;
  /** Ausgeschaltet verschwinden auch die Logos. */
  setEnabled: (enabled: boolean) => Promise<void>;
  /** Merkt sich, dass jemand diese Domains braucht. */
  ask: (domains: string[]) => Promise<void>;
  /** Domain → Stand ihres Logos, nur die, die eins haben. */
  versions: (domains: string[]) => Promise<Record<string, number>>;
  read: (domain: string) => Promise<Logo | null>;
  /** Die nächsten Domains, bei denen der Server nachsehen soll. */
  due: (limit: number) => Promise<string[]>;
  /** Hält fest, was auf der Website lag; war sie nicht erreichbar, bleibt das alte Logo. */
  checked: (domain: string, answer: LogoAnswer) => Promise<void>;
  /** Vergisst Domains, nach denen lange niemand gefragt hat. */
  forget: () => Promise<void>;
};

export const createLogoStore = (db: Db, now: () => Date = () => new Date()): LogoStore => {
  const table = schema.domainLogo;
  const ago = (ms: number) => new Date(now().getTime() - ms);

  /** Von den angefragten Domains die neuen, so viele noch Platz haben. */
  const roomFor = async (domains: string[]): Promise<string[]> => {
    const known = await db
      .select({ domain: table.domain })
      .from(table)
      .where(inArray(table.domain, domains));
    const have = new Set(known.map(({ domain }) => domain));
    const fresh = domains.filter((domain) => !have.has(domain));
    if (!fresh.length) return [];
    const [all] = await db.select({ count: count() }).from(table);
    return fresh.slice(0, Math.max(0, MAX_DOMAINS - (all?.count ?? 0)));
  };

  return {
    enabled: async () => {
      try {
        const [row] = await db
          .select()
          .from(schema.companySetting)
          .where(eq(schema.companySetting.key, SETTING));
        return row?.value === "on";
      } catch (error) {
        console.warn(`Logos: Schalter nicht lesbar, also aus: ${(error as Error).message}`);
        return false;
      }
    },
    setEnabled: async (enabled) => {
      const row = { key: SETTING, value: enabled ? "on" : "off", updatedAt: now() };
      await db
        .insert(schema.companySetting)
        .values(row)
        .onConflictDoUpdate({ target: schema.companySetting.key, set: row });
      if (!enabled) await db.delete(table);
    },
    ask: async (domains) => {
      if (!domains.length) return;
      // Nur einmal am Tag geschrieben, nicht bei jedem Öffnen jeder App.
      await db
        .update(table)
        .set({ askedAt: now() })
        .where(and(inArray(table.domain, domains), lt(table.askedAt, ago(DAY))));
      const fresh = await roomFor(domains);
      if (!fresh.length) return;
      await db
        .insert(table)
        .values(fresh.map((domain) => ({ domain, askedAt: now() })))
        .onConflictDoNothing();
    },
    versions: async (domains) => {
      if (!domains.length) return {};
      const rows = await db
        .select({ domain: table.domain, checkedAt: table.checkedAt })
        .from(table)
        .where(and(inArray(table.domain, domains), isNotNull(table.type)));
      return Object.fromEntries(
        rows.map(({ domain, checkedAt }) => [domain, checkedAt?.getTime() ?? 0]),
      );
    },
    read: async (domain) => {
      const [row] = await db.select().from(table).where(eq(table.domain, domain));
      return row?.type && row.image ? { type: row.type, image: row.image } : null;
    },
    due: async (limit) => {
      const rows = await db
        .select({ domain: table.domain })
        .from(table)
        .where(
          or(
            isNull(table.checkedAt),
            lt(table.checkedAt, ago(REFRESH_MS)),
            and(isNull(table.type), lt(table.checkedAt, ago(RETRY_MS))),
          ),
        )
        .orderBy(table.checkedAt)
        .limit(limit);
      return rows.map(({ domain }) => domain);
    },
    checked: async (domain, { reached, logo }) => {
      const found = logo
        ? { type: logo.type, image: Buffer.from(logo.image) }
        : reached
          ? { type: null, image: null }
          : {};
      await db
        .update(table)
        .set({ checkedAt: now(), ...found })
        .where(eq(table.domain, domain));
    },
    forget: async () => {
      await db.delete(table).where(lt(table.askedAt, ago(KEEP_MS)));
    },
  };
};
