// @vitest-environment node
/** Die gemerkten Zeiten in echtem SQLite, mit den Migrationen des Projekts. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { SQLiteBunSession } from "drizzle-orm/bun-sqlite/session";
import { BaseSQLiteDatabase, SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "../db";
import { createSnoozeStore } from "./store";

const MIGRATIONS = "server/db/migrations";

/** bun:sqlite gibt es im Node von Vitest nicht: node:sqlite in dessen Gestalt; `reads` zählt die Abfragen. */
const openDatabase = () => {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort())
    sqlite.exec(readFileSync(`${MIGRATIONS}/${file}`, "utf8"));
  const reads = vi.fn();
  const client = {
    prepare: (query: string) => {
      const statement = sqlite.prepare(query);
      return {
        run: (...params: SQLInputValue[]) => statement.run(...params),
        values: (...params: SQLInputValue[]) => {
          reads(query);
          return statement.all(...params).map((row) => Object.values(row));
        },
      };
    },
    transaction: (work: () => void) => ({
      deferred: () => {
        sqlite.exec("BEGIN");
        try {
          work();
          sqlite.exec("COMMIT");
        } catch (error) {
          sqlite.exec("ROLLBACK");
          throw error;
        }
      },
    }),
  };
  const dialect = new SQLiteSyncDialect();
  const session = new SQLiteBunSession(client as never, dialect, undefined);
  const db = new BaseSQLiteDatabase("sync", dialect, session, undefined);
  sqlite.exec(
    "INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u', 'Jonas', 'jonas@weber.test', 1, 0, 0)",
  );
  return { db: db as unknown as Db, reads };
};

// Dieselbe Mail vor und nach dem Zusammenlegen ihrer Unterhaltung (Stalwart 1.3.2, #735).
const [OLD, NEW] = ["caaaaaar", "buaaaaar"];
const [FIRST, SECOND] = ["2026-12-26T08:00:00.000Z", "2026-12-27T08:00:00.000Z"];
const [SENT_AT, LATER] = [new Date("2026-12-20T10:00:00Z"), new Date("2026-12-22T10:00:00Z")];

const snooze = (emailId: string, until = FIRST, accountId = "info") => ({
  accountId,
  emailId,
  until,
  by: "jonas",
  noReply: false,
});

const setup = () => {
  const { db, reads } = openDatabase();
  return { store: createSnoozeStore(db), reads };
};

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: SENT_AT }));
afterEach(() => vi.useRealTimers());

it("eine neue Zeit ersetzt den Eintrag unter der alten Kennung, nur im selben Konto", async () => {
  const { store } = setup();
  await store.put([snooze(OLD), snooze("buaaaaas"), snooze(OLD, FIRST, "jonas")], "u");
  await store.put([snooze(NEW, SECOND)], "u");
  expect(await store.list("info")).toEqual([snooze("buaaaaas"), snooze(NEW, SECOND)]);
  expect(await store.list("jonas")).toEqual([snooze(OLD, FIRST, "jonas")]);
});

it("behält dabei, wann die Zeit zuerst gemerkt wurde: danach sucht die Erinnerung", async () => {
  const { store } = setup();
  await store.put([{ ...snooze(OLD), noReply: true }], "u");
  vi.setSystemTime(LATER);
  await store.put([{ ...snooze(NEW, SECOND), noReply: true }, snooze("buaaaaas", SECOND)], "u");
  const due = await store.due(new Date(SECOND));
  expect(new Map(due.map((row) => [row.emailId, row.createdAt]))).toEqual(
    new Map([
      [NEW, SENT_AT],
      ["buaaaaas", LATER],
    ]),
  );
});

it("Zurückholen vergisst den Eintrag unter der alten Kennung, keinen anderen", async () => {
  const { store } = setup();
  await store.put([snooze(OLD), snooze("buaaaaas"), snooze(OLD, FIRST, "jonas")], "u");
  await store.remove("info", [NEW]);
  expect(await store.list("info")).toEqual([snooze("buaaaaas")]);
  expect(await store.list("jonas")).toHaveLength(1);
});

it("dieselbe Mail zweimal in einem Aufruf: Die letzte Zeit gilt", async () => {
  const { store } = setup();
  await store.put([snooze(OLD), snooze(NEW, SECOND)], "u");
  expect(await store.list("info")).toEqual([snooze(NEW, SECOND)]);
});

it("scheitert das Merken, bleiben die alten Zeiten", async () => {
  const { store } = setup();
  await store.put([snooze(OLD)], "u");
  await expect(store.put([snooze(NEW, SECOND)], "niemand")).rejects.toThrow();
  expect(await store.list("info")).toEqual([snooze(OLD)]);
});

it("liest den Bestand für viele Mails nur einmal: SQLite hält solange den ganzen Server an", async () => {
  const { store, reads } = setup();
  const digits = Array.from("bcdefghijklmnopqrstu");
  const many = digits.flatMap((a) => digits.map((b) => snooze(`caaaaa${a}${b}`)));
  await store.put(many, "u");
  expect(await store.list("info")).toHaveLength(400);
  reads.mockClear();
  await store.put(
    many.map((one) => ({ ...one, until: SECOND })),
    "u",
  );
  expect(reads).toHaveBeenCalledTimes(1);
  expect(new Set((await store.list("info")).map(({ until }) => until))).toEqual(new Set([SECOND]));
});
