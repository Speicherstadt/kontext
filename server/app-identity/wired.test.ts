// @vitest-environment node
/** Variablen, Firmenverwaltung, /api/app und die Seite zusammen, wie createApp sie verbindet. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { removeTempDir } from "../../dev/temp-dir";
import { createApp } from "../app";
import type { CompanyDeps } from "../company/context";
import { readEnv } from "../env";
import { testDatabase } from "../test-database";

const world = vi.hoisted(() => ({ db: null as unknown, company: null as unknown }));
vi.mock("../db", async () => ({
  schema: { ...(await import("../db/schema")), ...(await import("../db/oauth-schema")) },
  openDatabase: () => world.db,
}));
vi.mock("../company/routes", async (original) => {
  const routes = await original<typeof import("../company/routes")>();
  return {
    ...routes,
    createCompanyRoutes: (deps: CompanyDeps) => {
      world.company = deps;
      return routes.createCompanyRoutes(deps);
    },
  };
});

const ORIGIN = "http://localhost:3000";
const root = mkdtempSync(join(tmpdir(), "app-identity-"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  removeTempDir(root);
});

it("zeigt die Variablen und danach, was die Firmenverwaltung speichert, ohne Anmeldung", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("Bun", {
    file: (path: string) => {
      const isPage = path.endsWith("index.html");
      return Object.assign(new Blob(isPage ? [readFileSync(path)] : []), {
        exists: async () => isPage,
      });
    },
  });
  writeFileSync(join(root, "index.html"), "<title>Kontext</title>");
  world.db = testDatabase().db;
  const { app } = await createApp(
    readEnv({
      BETTER_AUTH_SECRET: "test-secret-only-for-tests-0123456789",
      BETTER_AUTH_URL: ORIGIN,
      STALWART_URL: "http://127.0.0.1:9",
      STALWART_ADMIN_KEY: "admin:geheim",
      DATABASE_PATH: ":memory:",
      STATIC_DIR: root,
      KONTEXT_APP_NAME: "Aus der Variable",
      KONTEXT_APP_COLOR: "green",
    }),
  );
  const shown = async () => {
    const page = await (await app.request(`${ORIGIN}/`)).text();
    return [
      await (await app.request(`${ORIGIN}/api/app`)).json(),
      page.match(/<title>(.*)<\/title>/)?.[1],
    ];
  };
  expect(await shown()).toEqual([{ name: "Aus der Variable", color: "green" }, "Aus der Variable"]);
  await (world.company as CompanyDeps).appIdentity.save({ name: "Weber", color: "blue" });
  expect(await shown()).toEqual([{ name: "Weber", color: "blue" }, "Weber"]);
});
