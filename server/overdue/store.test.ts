// @vitest-environment node
/** Fristen und wie weit erinnert ist, in echtem SQLite, mit den Migrationen des Projekts. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { expect, it } from "vitest";
import type { Db } from "../db";
import { createOverdueStore } from "./store";

const MIGRATIONS = "server/db/migrations";

/** bun:sqlite gibt es im Node von Vitest nicht; node:sqlite führt dieselben Anweisungen aus. */
const openDatabase = () => {
  const sqlite = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql"));
  for (const file of files.sort()) sqlite.exec(readFileSync(`${MIGRATIONS}/${file}`, "utf8"));
  return drizzle(async (query, params) => ({
    rows: sqlite
      .prepare(query)
      .all(...(params as SQLInputValue[]))
      .map((row) => Object.values(row)),
  })) as unknown as Db;
};

it("merkt sich Frist und Zeitpunkt je Postfach, auch über einen Neustart und „Aus“", async () => {
  const db = openDatabase();
  const store = createOverdueStore(db);
  expect([await store.openDeadlines(), await store.toldUntil()]).toEqual([{}, {}]);
  await store.saveOpenDeadline("info", 2);
  await store.saveOpenDeadline("rechnung", 5);
  await store.saveToldUntil("info", "2026-12-07T08:00:00.000Z");
  await store.saveToldUntil("rechnung", "2026-12-01T08:00:00.000Z");
  await store.saveToldUntil("info", "2026-12-08T08:00:00.000Z");
  await store.saveOpenDeadline("info", 0);
  const restarted = createOverdueStore(db);
  expect(await restarted.openDeadlines()).toEqual({ rechnung: 5 });
  expect(await restarted.toldUntil()).toEqual({
    info: "2026-12-08T08:00:00.000Z",
    rechnung: "2026-12-01T08:00:00.000Z",
  });
});
