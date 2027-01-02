/** The app's built files, when the server serves them itself (STATIC_DIR). */

import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { Hono } from "hono";
import { serveStatic as honoServeStatic, type ServeStaticOptions } from "hono/serve-static";
import type { AppIdentity } from "../../src/lib/app-identity";
import { createOwnFiles } from "../app-identity/files";

/** Bun-Wrapper auf `hono/serve-static` (`hono/bun` entfiel in Hono v5). */
const serveStatic = (options: ServeStaticOptions) =>
  honoServeStatic({
    ...options,
    getContent: async (path) => {
      const file = Bun.file(path);
      return (await file.exists()) ? file : null;
    },
    join,
    isDir: (path) =>
      stat(path)
        .then((entry) => entry.isDirectory())
        .catch(() => undefined),
  });

/** Registered last: every path no route took belongs to the app's router, except under /api/. */
export const mountStatic = (app: Hono, root: string, identity: () => Promise<AppIdentity>) => {
  const ownFile = createOwnFiles(identity, async (name) => {
    const file = Bun.file(join(root, name));
    return (await file.exists()) ? file.text() : null;
  });
  // Nicht an die App: Ihre Seite käme als 200 zurück, und wer JSON erwartet, hielte eine Route,
  // die es hier nicht gibt (ohne STALWART_ADMIN_KEY die Firmenverwaltung), für einen Fehler.
  app.all("/api/*", (c) => c.json({ error: "Unbekannter Pfad" }, 404));
  // `precompressed`: the .br or .gz made at build time (dev/precompress.ts), as the browser
  // accepts; Caddy passes an encoded answer on as it is.
  app.use(
    "/assets/*",
    serveStatic({
      root,
      precompressed: true,
      onFound: (_path, c) => c.header("cache-control", "public, max-age=31536000, immutable"),
    }),
  );
  // The page and the manifest with this instance's name and icon, where they are not Kontext's own.
  app.get("*", async (c, next) => (await ownFile(c.req.path)) ?? next());
  // The service worker, the page and the manifest are asked for again every time: a new
  // version must never hang in a cache (the worker itself then caches by content hash).
  const fresh = (path: string) => /(\/service-worker\.js|\.html|\.webmanifest)$/.test(path);
  app.use(
    "*",
    serveStatic({
      root,
      precompressed: true,
      onFound: (path, c) => {
        if (fresh(path)) c.header("cache-control", "no-cache");
      },
    }),
  );
  // Every path left belongs to the app's router.
  app.get("*", async (_, next) => (await ownFile("/index.html")) ?? next());
  app.get(
    "*",
    serveStatic({
      root,
      path: "index.html",
      precompressed: true,
      onFound: (_path, c) => c.header("cache-control", "no-cache"),
    }),
  );
};
