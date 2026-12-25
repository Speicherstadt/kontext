// @vitest-environment node
/** Das Protokoll in echtem SQLite, mit den Migrationen des Projekts: anfügen, blättern, filtern, ablaufen. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { describe, expect, it } from "vitest";
import type { Db } from "../db";
import type { AuditAction, AuditParty } from "./audit-actions";
import { createAuditLog } from "./audit-log";

const MIGRATIONS = "server/db/migrations";

/** bun:sqlite gibt es im Node von Vitest nicht; node:sqlite führt dieselben Anweisungen aus. */
const openDatabase = () => {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(`${MIGRATIONS}/${file}`, "utf8"));
  }
  const db = drizzle(async (query, params, method) => {
    const statement = sqlite.prepare(query);
    if (method === "run") {
      statement.run(...(params as SQLInputValue[]));
      return { rows: [] };
    }
    return {
      rows: statement.all(...(params as SQLInputValue[])).map((row) => Object.values(row)),
    };
  });
  return { sqlite, db: db as unknown as Db };
};

const CHEF: AuditParty = { id: "1", name: "Jonas Weber", email: "chef@firma.de" };
const ANNA: AuditParty = { id: "2", name: "Anna Weber", email: "anna@firma.de" };
const INFO: AuditParty = { id: "g", name: "Büro", email: "info@firma.de" };
const DAY = 86_400_000;

const setup = () => {
  const clock = { now: new Date("2026-12-01T08:00:00Z") };
  const { sqlite, db } = openDatabase();
  const log = createAuditLog(db, () => clock.now);
  const add = (action: AuditAction, targets: AuditParty[] = [], actor = CHEF) =>
    log.add({ actor, action, targets, details: [{ field: "count", value: 1 }] });
  const actions = async (query: Partial<Parameters<typeof log.list>[0]> = {}) =>
    (await log.list({ limit: 50, ...query })).entries.map(({ action }) => action);
  return { sqlite, log, add, actions, clock };
};

describe("createAuditLog", () => {
  it("gibt zurück, was angefügt wurde, das Neueste zuerst", async () => {
    const { log, add } = setup();
    await add("access.password", [ANNA]);
    await add("data.backupRun");
    const { entries, next } = await log.list({ limit: 50 });
    expect(next).toBeNull();
    expect(entries).toEqual([
      expect.objectContaining({ id: 2, action: "data.backupRun", targets: [] }),
      {
        id: 1,
        at: "2026-12-01T08:00:00.000Z",
        actor: CHEF,
        action: "access.password",
        targets: [ANNA],
        details: [{ field: "count", value: 1 }],
      },
    ]);
  });

  it("blättert ohne Lücke und ohne Doppelte, auch wenn dazwischen etwas dazukommt", async () => {
    const { log, add } = setup();
    for (const _ of Array.from({ length: 5 })) await add("data.backupRun");
    const first = await log.list({ limit: 2 });
    await add("data.backupRun");
    const second = await log.list({ limit: 2, before: first.next! });
    const third = await log.list({ limit: 2, before: second.next! });
    expect([first, second, third].map((page) => page.entries.map(({ id }) => id))).toEqual([
      [5, 4],
      [3, 2],
      [1],
    ]);
    expect(third.next).toBeNull();
  });

  it("filtert nach Person, als handelnde und als betroffene, und nach Art", async () => {
    const { add, actions } = setup();
    await add("access.password", [ANNA]);
    await add("mailboxes.change", [INFO, ANNA]);
    await add("people.vacation", [CHEF], ANNA);
    await add("data.backupRun");
    expect(await actions({ person: "2" })).toEqual([
      "people.vacation",
      "mailboxes.change",
      "access.password",
    ]);
    expect(await actions({ person: "g" })).toEqual(["mailboxes.change"]);
    expect(await actions({ area: "access" })).toEqual(["access.password"]);
    expect(await actions({ area: "people", person: "1" })).toEqual(["people.vacation"]);
  });

  it("nimmt den Filter als Wert, nie als SQL oder Muster", async () => {
    const { add, actions } = setup();
    await add("access.password", [ANNA]);
    for (const person of ["' or 1=1 --", "%", "2%", '2"'])
      expect(await actions({ person })).toEqual([]);
  });

  it("nennt jedes Konto einmal, mit dem zuletzt festgehaltenen Namen", async () => {
    const { log, add } = setup();
    await add("people.change", [ANNA]);
    await add("people.delete", [{ ...ANNA, name: "Anna Klein" }]);
    const parties = await log.parties();
    expect(parties).toHaveLength(2);
    expect(parties).toEqual(expect.arrayContaining([CHEF, { ...ANNA, name: "Anna Klein" }]));
  });

  it("behält ein Jahr, bis die Firma etwas anderes wählt, und löscht nur Abgelaufenes", async () => {
    const { log, add, actions, clock } = setup();
    expect(await log.days()).toBe(365);
    await add("access.password");
    clock.now = new Date(clock.now.getTime() + 300 * DAY);
    await add("data.backupRun");
    clock.now = new Date(clock.now.getTime() + 65 * DAY);
    expect(await log.prune()).toBe(0);
    clock.now = new Date(clock.now.getTime() + 1);
    expect(await log.prune()).toBe(1);
    expect(await actions()).toEqual(["data.backupRun"]);
    await log.setDays(90);
    expect(await log.days()).toBe(90);
    expect(await log.prune()).toBe(0);
  });

  it("nimmt für einen unlesbaren Wert die Vorgabe statt alles oder nichts zu löschen", async () => {
    const { log, sqlite } = setup();
    for (const value of ["0", "-1", "", "ewig"]) {
      sqlite
        .prepare("insert or replace into company_setting values ('audit_retention_days', ?, 0)")
        .run(value);
      expect(await log.days()).toBe(365);
    }
  });

  it("vergibt eine Nummer nach dem Ablauf nie neu", async () => {
    const { log, add, clock } = setup();
    await add("data.backupRun");
    clock.now = new Date(clock.now.getTime() + 400 * DAY);
    await log.prune();
    await add("data.backupRun");
    expect((await log.list({ limit: 1 })).entries[0]!.id).toBe(2);
  });
});
