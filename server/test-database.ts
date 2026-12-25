/** Nur für Tests: echtes SQLite mit den Migrationen des Projekts, ohne bun:sqlite (Vitest läuft in Node). */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { Db } from "./db";
import type { SecondStep } from "./second-step";

const MIGRATIONS = "server/db/migrations";

export const testDatabase = () => {
  const sqlite = new DatabaseSync(":memory:");
  for (const name of readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort())
    sqlite.exec(readFileSync(`${MIGRATIONS}/${name}`, "utf8"));
  const db = drizzle(async (query, params, method) => {
    const statement = sqlite.prepare(query);
    const values = params as SQLInputValue[];
    if (method === "run") {
      statement.run(...values);
      return { rows: [] };
    }
    if (method === "get") {
      const row = statement.get(...values);
      return { rows: (row && Object.values(row)) as never };
    }
    return { rows: statement.all(...values).map((row) => Object.values(row)) };
  });
  return { sqlite, db: db as unknown as Db };
};

/** Eine Person mit einer Sitzung und deren Zugang; `mark` ist der Vermerk der zweiten Stufe. */
export const addSession = (
  sqlite: DatabaseSync,
  { id, user, mark = null }: { id: string; user: string; mark?: SecondStep | null },
) => {
  const later = Date.now() + 3_600_000;
  sqlite
    .prepare(`INSERT OR IGNORE INTO user (id, name, email, email_verified, created_at, updated_at)
      VALUES (?, ?, ?, 1, 0, 0)`)
    .run(user, user, `${user}@firma.test`);
  sqlite
    .prepare(`INSERT INTO session (id, expires_at, token, user_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, 0)`)
    .run(id, later, `token-${id}`, user);
  sqlite
    .prepare(`INSERT INTO stalwart_grant
      (session_id, access_token, refresh_token, access_expires_at, second_step, updated_at)
      VALUES (?, ?, 'r', ?, ?, 0)`)
    .run(id, `access-${id}`, later, mark);
};
