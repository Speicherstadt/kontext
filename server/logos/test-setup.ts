/** Für die Tests der Logos: echtes SQLite mit den Migrationen des Projekts, Uhr und Internet erfunden. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import type { Db } from "../db";
import type { FetchLogo, LogoAnswer } from "./fetch-logo";
import { createLogoRoutes } from "./routes";
import { createLogoRunner } from "./runner";
import { createLogoStore } from "./store";
import { png } from "./test-images";

const MIGRATIONS = "server/db/migrations";

export const FOUND: LogoAnswer = { reached: true, logo: { type: "image/png", image: png(96) } };
export const NONE: LogoAnswer = { reached: true, logo: null };
export const AWAY: LogoAnswer = { reached: false, logo: null };

/** bun:sqlite gibt es im Node von Vitest nicht; node:sqlite führt dieselben Anweisungen aus. */
export const openDatabase = () => {
  const sqlite = new DatabaseSync(":memory:");
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql"));
  for (const file of files.sort()) sqlite.exec(readFileSync(`${MIGRATIONS}/${file}`, "utf8"));
  const db = drizzle(async (query, params) => ({
    rows: sqlite
      .prepare(query)
      .all(...(params as SQLInputValue[]))
      .map((row) => Object.values(row)),
  })) as unknown as Db;
  return { sqlite, db };
};

/** Ein Server, wie er nach dem Update dasteht: Niemand hat die Logos eingeschaltet. */
export const freshServer = (fetchLogo?: FetchLogo) => {
  const clock = { now: Date.parse("2026-12-01T08:00:00Z") };
  const web: Record<string, LogoAnswer> = { "firma.de": FOUND };
  const fetched: string[] = [];
  const told = { changes: 0 };
  const signedIn = { is: true };
  const { sqlite, db } = openDatabase();
  const store = createLogoStore(db, () => new Date(clock.now));
  const runner = createLogoRunner({
    store,
    fetchLogo: async (domain, stop) => {
      fetched.push(domain);
      return fetchLogo ? fetchLogo(domain, stop) : (web[domain] ?? NONE);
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
  return { clock, web, fetched, told, signedIn, sqlite, store, runner, app, ask };
};

/** Derselbe Server, nachdem die Firmenverwaltung die Logos eingeschaltet hat. */
export const switchedOn = async (fetchLogo?: FetchLogo) => {
  const server = freshServer(fetchLogo);
  await server.store.setEnabled(true);
  return server;
};
