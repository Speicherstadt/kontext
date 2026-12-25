// @vitest-environment node
/** Logos von der Anfrage bis zum Bild, in echtem SQLite mit den Migrationen des Projekts. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { describe, expect, it } from "vitest";
import type { Db } from "../db";
import type { LogoAnswer } from "./fetch-logo";
import { createLogoRoutes } from "./routes";
import { createLogoRunner } from "./runner";
import { createLogoStore, MAX_DOMAINS } from "./store";
import { png } from "./test-images";

const MIGRATIONS = "server/db/migrations";
const DAY = 86_400_000;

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

const FOUND: LogoAnswer = { reached: true, logo: { type: "image/png", image: png(96) } };
const NONE: LogoAnswer = { reached: true, logo: null };
const AWAY: LogoAnswer = { reached: false, logo: null };

const setup = () => {
  const clock = { now: Date.parse("2026-12-01T08:00:00Z") };
  const web: Record<string, LogoAnswer> = { "firma.de": FOUND };
  const fetched: string[] = [];
  const told = { changes: 0 };
  const signedIn = { is: true };
  const store = createLogoStore(openDatabase(), () => new Date(clock.now));
  const runner = createLogoRunner({
    store,
    fetchLogo: async (domain) => {
      fetched.push(domain);
      return web[domain] ?? NONE;
    },
    changed: () => {
      told.changes += 1;
    },
  });
  const app = createLogoRoutes({
    store,
    runner,
    accountsOf: async () =>
      signedIn.is ? [{ id: "anna", isPersonal: true, isReadOnly: false }] : null,
  });
  /** Was die App erfährt, und danach alles geholt. */
  const ask = async (...domains: string[]) => {
    const response = await app.request("/", { method: "POST", body: JSON.stringify({ domains }) });
    const { logos } = (await response.json()) as { logos: Record<string, number> };
    await runner.wake();
    return logos;
  };
  return { clock, web, fetched, told, signedIn, store, runner, app, ask };
};

describe("Logos der Absender", () => {
  it("holt ein Logo einmal für alle und gibt es als Bild aus", async () => {
    const { ask, app, fetched, told } = setup();
    expect(await ask("firma.de", "ohne.de")).toEqual({});
    expect(told.changes).toBe(1);
    const logos = await ask("firma.de", "ohne.de");
    expect(Object.keys(logos)).toEqual(["firma.de"]);
    expect(fetched.sort()).toEqual(["firma.de", "ohne.de"]);

    const image = await app.request(`/firma.de?v=${logos["firma.de"]}`);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png(96));
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("content-security-policy")).toBe("sandbox");
    expect((await app.request("/ohne.de")).status).toBe(404);
  });

  it("fragt nur registrierte Domains ab, keine Hosts und keine Mailanbieter", async () => {
    const { ask, fetched } = setup();
    await ask(
      "intern.firma.de",
      "gmail.com",
      "127.0.0.1",
      "localhost",
      "firma.de/pfad",
      "FIRMA.de",
    );
    expect(fetched).toEqual([]);
  });

  it("will eine Anmeldung und eine Liste", async () => {
    const { app, signedIn } = setup();
    expect((await app.request("/", { method: "POST", body: "{}" })).status).toBe(400);
    signedIn.is = false;
    expect((await app.request("/", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await app.request("/firma.de")).status).toBe(401);
  });

  it("sieht nach einem Monat wieder nach und behält das Logo, wenn die Website weg ist", async () => {
    const { ask, clock, web, fetched, runner } = setup();
    await ask("firma.de");
    clock.now += 29 * DAY;
    await runner.tick();
    expect(fetched).toEqual(["firma.de"]);
    clock.now += 2 * DAY;
    web["firma.de"] = AWAY;
    await runner.tick();
    expect(fetched).toEqual(["firma.de", "firma.de"]);
    expect(Object.keys(await ask("firma.de"))).toEqual(["firma.de"]);
    clock.now += 31 * DAY;
    web["firma.de"] = NONE;
    await runner.tick();
    expect(await ask("firma.de")).toEqual({});
  });

  it("vergisst Domains, nach denen lange niemand fragt", async () => {
    const { ask, clock, store, runner } = setup();
    await ask("firma.de");
    clock.now += 60 * DAY;
    await ask("firma.de");
    clock.now += 60 * DAY;
    await runner.tick();
    expect(await store.read("firma.de")).not.toBeNull();
    clock.now += 31 * DAY;
    await runner.tick();
    expect(await store.read("firma.de")).toBeNull();
  });

  it("holt und zeigt ausgeschaltet nichts mehr", async () => {
    const { ask, app, store, fetched } = setup();
    await ask("firma.de");
    await store.setEnabled(false);
    expect((await app.request("/firma.de")).status).toBe(404);
    expect(await ask("firma.de", "neu.de")).toEqual({});
    expect(fetched).toEqual(["firma.de"]);
    await store.setEnabled(true);
    await ask("firma.de");
    expect(Object.keys(await ask("firma.de"))).toEqual(["firma.de"]);
  });

  it("merkt sich nicht beliebig viele Domains", async () => {
    const { store } = setup();
    const many = (count: number, tag: string) =>
      Array.from({ length: count }, (_, index) => `${tag}${index}.de`);
    await store.ask(many(MAX_DOMAINS - 1, "a"));
    await store.ask(many(5, "b"));
    expect(await store.due(MAX_DOMAINS * 2)).toHaveLength(MAX_DOMAINS);
  });
});
