// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { removeTempDir } from "../../dev/temp-dir";
import { getIdleLogout } from "../../src/features/company/idle-logout";
import { mountStatic } from "./static";

const PAGE = "<!doctype html><title>Kontext</title>";
const dirs: string[] = [];

/** Ein Server ohne Firmenverwaltung (kein STALWART_ADMIN_KEY), der die App selbst ausliefert. */
const serve = () => {
  const root = mkdtempSync(join(tmpdir(), "static-"));
  dirs.push(root);
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "index.html"), PAGE);
  writeFileSync(join(root, "assets", "app.js"), "1");
  const app = new Hono();
  app.get("/api/version", (c) => c.json({ version: "1" }));
  mountStatic(app, root);
  return app;
};

beforeEach(() => {
  // Vitest läuft in Node: von Bun braucht der Server hier nur die Dateien.
  vi.stubGlobal("Bun", {
    file: (path: string) => {
      const isFile = existsSync(path) && statSync(path).isFile();
      return Object.assign(new Blob(isFile ? [readFileSync(path)] : []), {
        exists: async () => isFile,
      });
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const dir of dirs.splice(0)) removeTempDir(dir);
});

it.each(["GET", "POST"])(
  "antwortet auf einen unbekannten Pfad der API mit 404 (%s)",
  async (method) => {
    const response = await serve().request("/api/gibt-es-nicht", { method });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
  },
);

it("lässt die Routen der API und die Seiten der App, wie sie sind", async () => {
  const app = serve();
  await expect((await app.request("/api/version")).json()).resolves.toEqual({ version: "1" });
  for (const path of ["/", "/mail/all/inbox", "/apidoc"]) {
    const page = await app.request(path);
    expect(page.status).toBe(200);
    await expect(page.text()).resolves.toBe(PAGE);
  }
});

// Ohne die Frist gibt das Gerät seine Kopie ohne Netz nicht heraus (src/auth/device-copy.ts, #843).
it("sagt der App ohne Firmenverwaltung, dass es keine Frist fürs Abmelden gibt", async () => {
  const app = serve();
  vi.stubGlobal("fetch", (path: string) => app.request(path));
  await expect(getIdleLogout()).resolves.toBe(0);
});
