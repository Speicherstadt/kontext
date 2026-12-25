/** The IMAP moves (Gmail & Co.) in Kontext's SQLite, with the sealed password and the state. */
import { desc, eq } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { uploadQuotaNotice } from "./upload-quota";

/** Wie oft ein aktiver Umzug läuft (sync-runner.ts). */
export const SYNC_EVERY_MS = 15 * 60 * 1000;

/** Upload-Grenze im Umzug erreicht: Er geht von selbst weiter (sync-runner.ts, m365/sync.ts). */
export const MOVE_QUOTA_NOTICE = uploadQuotaNotice(
  `Der Umzug versucht es alle ${SYNC_EVERY_MS / 60_000} Minuten erneut und macht dann von selbst weiter.`,
);

export type SyncStatus = "active" | "running" | "login-failed" | "finished";
/** Per old folder: for IMAP its UIDVALIDITY and last UID, for Microsoft 365 the delta link. */
export type FolderState = { uidValidity?: string; lastUid?: number; deltaLink?: string };
/** Mails imported, put into one more folder, failed; contacts and appointments added. */
export type SyncCounts = {
  imported: number;
  added: number;
  failed: number;
  contacts?: number;
  events?: number;
  /** Namen der Kategorien, die nicht mehr in das Postfach passten (categories.ts). */
  categoriesLeftOut?: string[];
};

/** So viele Namen merkt sich der Bericht: Wie viele Marken es gibt, bestimmt das alte Postfach. */
const MAX_LEFT_OUT = 100;

/**
 * Beide Listen, jeder Name einmal, ohne auf Groß- und Kleinschreibung zu achten; nach
 * `MAX_LEFT_OUT` Namen steht „…“ für den Rest.
 */
const namesOnce = (names: string[], more: string[]): string[] => {
  const once = new Map<string, string>();
  for (const name of [...names, ...more]) {
    const key = name.toLowerCase();
    if (!once.has(key)) once.set(key, name);
  }
  const all = [...once.values()];
  return all.length > MAX_LEFT_OUT ? [...all.slice(0, MAX_LEFT_OUT), "…"] : all;
};

/** Der Stand mit dem, was dazukam; Kontakte und Termine zählt nur der Umzug von Microsoft 365. */
export const addCounts = (counts: SyncCounts, more: Partial<SyncCounts>): SyncCounts => ({
  ...counts,
  imported: counts.imported + (more.imported ?? 0),
  added: counts.added + (more.added ?? 0),
  failed: counts.failed + (more.failed ?? 0),
  ...(more.contacts === undefined ? {} : { contacts: (counts.contacts ?? 0) + more.contacts }),
  ...(more.categoriesLeftOut
    ? { categoriesLeftOut: namesOnce(counts.categoriesLeftOut ?? [], more.categoriesLeftOut) }
    : {}),
  ...(more.events === undefined ? {} : { events: (counts.events ?? 0) + more.events }),
});

export type Sync = {
  id: string;
  accountId: string;
  accountEmail: string;
  provider: string;
  host: string;
  port: number;
  login: string;
  secret: string;
  status: SyncStatus;
  state: Record<string, FolderState>;
  counts: SyncCounts;
  lastRunAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Der gespeicherte Stand je Ordnerpfad. Ohne Prototyp: Ein Ordner beim Anbieter darf heißen, wie
 * er will, auch „__proto__“ (wie `statesOf` in server/external/folders.ts).
 */
export const folderStates = (stored: string): Sync["state"] =>
  Object.assign(Object.create(null), JSON.parse(stored));

type Row = typeof schema.mailSync.$inferSelect;
const toSync = (row: Row): Sync => ({
  ...row,
  state: folderStates(row.state),
  counts: JSON.parse(row.counts) as SyncCounts,
});

type Patch = Partial<
  Pick<Sync, "status" | "state" | "counts" | "lastRunAt" | "lastError" | "secret">
>;

export const createSyncs = (db: Db) => {
  const get = async (id: string): Promise<Sync | null> => {
    const [row] = await db.select().from(schema.mailSync).where(eq(schema.mailSync.id, id));
    return row ? toSync(row) : null;
  };

  const list = async (): Promise<Sync[]> =>
    (await db.select().from(schema.mailSync).orderBy(desc(schema.mailSync.createdAt))).map(toSync);

  const create = async (
    input: Pick<
      Sync,
      "accountId" | "accountEmail" | "provider" | "host" | "port" | "login" | "secret"
    >,
  ): Promise<Sync> => {
    const now = new Date();
    const row = {
      ...input,
      id: crypto.randomUUID(),
      status: "active" as const,
      state: "{}",
      counts: JSON.stringify({ imported: 0, added: 0, failed: 0 }),
      lastRunAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(schema.mailSync).values(row);
    return toSync(row);
  };

  const update = async (id: string, patch: Patch): Promise<void> => {
    const { state, counts, ...rest } = patch;
    await db
      .update(schema.mailSync)
      .set({
        ...rest,
        ...(state ? { state: JSON.stringify(state) } : {}),
        ...(counts ? { counts: JSON.stringify(counts) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.mailSync.id, id));
  };

  return { get, list, create, update };
};

export type Syncs = ReturnType<typeof createSyncs>;
