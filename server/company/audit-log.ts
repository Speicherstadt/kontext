/**
 * Das Protokoll der Firmenverwaltung in Kontexts SQLite: anfügen und lesen. Ändern lässt sich ein Eintrag
 * nicht, und löschen nur durch den Ablauf der Aufbewahrung (company_setting "audit_retention_days").
 */
import { and, desc, eq, like, lt, sql } from "drizzle-orm";
import { retentionCutoff } from "../chat/chat";
import type { Db } from "../db";
import * as schema from "../db/schema";
import {
  AUDIT_DAYS,
  AUDIT_DEFAULT_DAYS,
  type AuditAction,
  type AuditDetail,
  type AuditFilter,
  type AuditPage,
  type AuditParty,
  type NewAuditEntry,
} from "./audit-actions";

const KEY = "audit_retention_days";

export type AuditLog = {
  add: (entry: NewAuditEntry) => Promise<void>;
  /** Eine Seite ab `before` (ohne ihn: die neueste). */
  list: (query: AuditFilter & { before?: number; limit: number }) => Promise<AuditPage>;
  /** Alle Konten, die im Protokoll vorkommen, mit dem Namen aus ihrem letzten Eintrag. */
  parties: () => Promise<AuditParty[]>;
  days: () => Promise<number>;
  setDays: (days: number) => Promise<void>;
  /** Löscht, was älter als die Aufbewahrung ist; wie viele Einträge es waren. */
  prune: () => Promise<number>;
};

const { auditLog, companySetting } = schema;

type Row = typeof auditLog.$inferSelect;

const toEntry = (row: Row) => ({
  id: row.id,
  at: row.createdAt.toISOString(),
  actor: { id: row.actorId, name: row.actorName, email: row.actorEmail },
  action: row.action as AuditAction,
  targets: JSON.parse(row.targets) as AuditParty[],
  details: JSON.parse(row.details) as AuditDetail[],
});

/** Wer etwas getan hat oder wen es betrifft: „Wer hat Anna Zugriff gegeben?“ */
const involves = (person: string) =>
  sql`(${auditLog.actorId} = ${person} or exists (
    select 1 from json_each(${auditLog.targets}) where json_extract(value, '$.id') = ${person}))`;

/** Jede Nennung eines Kontos, als handelnde Person und als betroffenes. */
const MENTIONS = sql`(
  select id as entry, actor_id as party, actor_name as name, actor_email as email from audit_log
  union all
  select audit_log.id, json_extract(value, '$.id'), json_extract(value, '$.name'),
    json_extract(value, '$.email') from audit_log, json_each(audit_log.targets)
) as mention`;

export const createAuditLog = (db: Db, now: () => Date = () => new Date()): AuditLog => {
  const days = async () => {
    const [row] = await db.select().from(companySetting).where(eq(companySetting.key, KEY));
    const stored = Number(row?.value);
    return (AUDIT_DAYS as readonly number[]).includes(stored) ? stored : AUDIT_DEFAULT_DAYS;
  };

  return {
    add: async ({ actor, action, targets, details }) => {
      await db.insert(auditLog).values({
        createdAt: now(),
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
        action,
        targets: JSON.stringify(targets),
        details: JSON.stringify(details),
      });
    },
    list: async ({ person, area, before, limit }) => {
      const rows = await db
        .select()
        .from(auditLog)
        .where(
          and(
            before === undefined ? undefined : lt(auditLog.id, before),
            area ? like(auditLog.action, `${area}.%`) : undefined,
            person ? involves(person) : undefined,
          ),
        )
        .orderBy(desc(auditLog.id))
        // Einer mehr zeigt, ob noch eine Seite folgt.
        .limit(limit + 1);
      const entries = rows.slice(0, limit).map(toEntry);
      return { entries, next: rows.length > limit ? (entries.at(-1)?.id ?? null) : null };
    },
    parties: async () => {
      // Neben max() stehen in SQLite die übrigen Spalten derselben Zeile
      // (https://sqlite.org/lang_select.html#bareagg): der Name aus dem letzten Eintrag.
      const rows = await db
        .select({
          id: sql<string>`mention.party`,
          name: sql<string>`mention.name`,
          email: sql<string>`mention.email`,
          last: sql<number>`max(mention.entry)`,
        })
        .from(MENTIONS)
        .groupBy(sql`mention.party`);
      return rows.map(({ id, name, email }) => ({ id, name, email }));
    },
    days,
    setDays: async (value) => {
      const row = { key: KEY, value: String(value), updatedAt: now() };
      await db
        .insert(companySetting)
        .values(row)
        .onConflictDoUpdate({ target: companySetting.key, set: row });
    },
    prune: async () => {
      const cutoff = retentionCutoff(await days(), now());
      if (!cutoff) return 0;
      const gone = await db
        .delete(auditLog)
        .where(lt(auditLog.createdAt, cutoff))
        .returning({ id: auditLog.id });
      return gone.length;
    },
  };
};
