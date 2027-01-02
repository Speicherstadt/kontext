/**
 * Kontext as an installable app, against the built app as in production (served by the server
 * from dist/, see playwright.config.ts): caching headers, manifest, offline start, a share from
 * another app, and above all that a new version reaches the user.
 */
import { readFile, writeFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { compressFile } from "../dev/precompress";
import { login } from "./helpers";
import { APP } from "./lane";
import { workerReady } from "./offline-helpers";

const WORKER = "dist/service-worker.js";

/** The worker as a build writes it: with its Brotli and gzip copies, which the server prefers. */
const writeWorker = async (source: string) => {
  await writeFile(WORKER, source);
  await compressFile(WORKER);
};

/** The page is controlled by an active service worker (after a reload on first visit). */
const controlled = async (page: Page) => {
  await page.goto("/login");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
};

test.describe("App (PWA)", () => {
  test("liefert Worker, Seite und Manifest immer frisch, Bausteine dauerhaft", async ({
    request,
  }) => {
    for (const path of ["/service-worker.js", "/manifest.webmanifest", "/login"]) {
      const response = await request.get(path);
      expect(response.ok(), path).toBe(true);
      expect(response.headers()["cache-control"], path).toBe("no-cache");
    }
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({
      name: "Kontext",
      display: "standalone",
      protocol_handlers: [{ protocol: "mailto", url: "/compose?mailto=%s" }],
      share_target: { action: "/share-target", method: "POST" },
    });
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === "maskable")).toBe(
      true,
    );
  });

  test("liefert Seite und Bausteine mit Brotli, wenn der Browser es nimmt", async ({ request }) => {
    const page = await request.get("/login", { headers: { "accept-encoding": "br, gzip" } });
    expect(page.headers()["content-encoding"]).toBe("br");
    expect(await page.text()).toContain('<div id="root">');
    const script = (await page.text()).match(/\/assets\/index-[\w-]+\.js/)?.[0];
    expect(script).toBeTruthy();
    for (const [accept, encoding] of [
      ["br, gzip", "br"],
      ["gzip", "gzip"],
    ] as const) {
      const response = await request.get(script!, { headers: { "accept-encoding": accept } });
      expect(response.headers()["content-encoding"], accept).toBe(encoding);
      expect(response.headers().vary, accept).toContain("Accept-Encoding");
      expect(response.headers()["cache-control"]).toContain("immutable");
    }
  });

  test("lädt beim ersten Besuch nur vor, was ohne Netz gebraucht wird", async ({ request }) => {
    const worker = await (await request.get("/service-worker.js")).text();
    const precached = [...worker.matchAll(/assets\/[\w.-]+/g)].map((match) => match[0]);
    expect(precached.some((path) => /^assets\/index-.+\.js$/.test(path))).toBe(true);
    // Calls need the network, S/MIME and other alphabets are rare: cached when first used.
    expect(precached.filter((path) => /livekit|node-forge|cyrillic|vietnamese/.test(path))).toEqual(
      [],
    );
  });

  test("hebt weder das Manifest auf noch die großen Symbole in anderen Farben", async ({
    page,
  }) => {
    await controlled(page);
    const kept = await page.evaluate(async () => {
      const opened = await Promise.all((await caches.keys()).map((name) => caches.open(name)));
      const requests = await Promise.all(opened.map((cache) => cache.keys()));
      return requests.flat().map(({ url }) => new URL(url).pathname);
    });
    expect(kept).toEqual(expect.arrayContaining(["/index.html", "/icons/blue/favicon.svg"]));
    // Name und Symbol der Instanz stehen darin: Eine Änderung soll der Browser ohne neue Version sehen.
    expect(kept.filter((path) => /^\/(manifest\.webmanifest|icons\/.*\.png)$/.test(path))).toEqual(
      [],
    );
  });

  test("lässt die Adresse eines Kalender-Links beim Server", async ({ page }) => {
    await controlled(page);
    const answer = await page.goto("/calfeed/a1-b2.ics");
    expect(answer?.fromServiceWorker()).toBe(false);
  });

  test("startet auch ohne Netz", async ({ page, context }) => {
    await controlled(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();
    await expect(page.getByText("Keine Verbindung.")).toBeVisible();
    await context.setOffline(false);
  });

  test("heißt ohne Netz, wie der Server sie zuletzt nannte", async ({ page, context }) => {
    await controlled(page);
    await page.evaluate(() =>
      localStorage.setItem("kontext.appIdentity", '{"name":"Kontext Weber","color":"blue"}'),
    );
    await context.setOffline(true);
    await page.reload();
    await expect(page).toHaveTitle("Kontext Weber");
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
      "href",
      "/icons/blue/favicon.svg",
    );
    await context.setOffline(false);
  });

  test("bietet eine neue Version an und lädt sie erst auf Wunsch", async ({ page }) => {
    await controlled(page);
    const first = await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.active?.scriptURL,
    );
    const original = await readFile(WORKER, "utf8");
    try {
      // A new build on the server: the worker's bytes change.
      await writeWorker(`${original}\n// new build ${Date.now()}\n`);
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
      const banner = page
        .getByRole("status")
        .filter({ hasText: "Eine neue Version von Kontext ist da." });
      await expect(banner).toBeVisible();
      // Waiting, not swapped in by itself.
      expect(
        await page.evaluate(async () =>
          Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
        ),
      ).toBe(true);
      // "Neu laden": the new version takes over and the page loads again under it.
      const reloaded = page.waitForEvent("load");
      await banner.getByRole("button", { name: "Neu laden" }).click();
      await reloaded;
      await expect
        .poll(() =>
          page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            return Boolean(registration?.active && !registration.waiting);
          }),
        )
        .toBe(true);
      await expect(banner).toHaveCount(0);
      expect(first).toContain("/service-worker.js");
    } finally {
      await writeWorker(original);
    }
  });

  test("lädt die neue Version auch in einem hart neu geladenen Tab", async ({ page, context }) => {
    await controlled(page);
    const original = await readFile(WORKER, "utf8");
    const other = await context.newPage();
    try {
      await writeWorker(`${original}\n// new build ${Date.now()}\n`);
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
      const bannerIn = (tab: Page) =>
        tab.getByRole("status").filter({ hasText: "Eine neue Version von Kontext ist da." });
      await expect(bannerIn(page)).toBeVisible();
      // A second tab after Ctrl+Shift+R (or reload with DevTools' "Disable cache"): loaded past
      // the worker, so no controller, while the first tab keeps the new version waiting.
      await other.goto("/login");
      const cdp = await context.newCDPSession(other);
      const hardReloaded = other.waitForEvent("load");
      await cdp.send("Page.reload", { ignoreCache: true });
      await hardReloaded;
      expect(await other.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false);
      await expect(bannerIn(other)).toBeVisible();
      const reloaded = other.waitForEvent("load");
      await bannerIn(other).getByRole("button", { name: "Neu laden" }).click();
      await reloaded;
      await expect(bannerIn(other)).toHaveCount(0);
      expect(await other.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    } finally {
      await writeWorker(original);
      await other.close();
    }
  });

  test("bietet eine neue Version auch nach gescheiterten Installationen an, in jedem Tab", async ({
    page,
    context,
  }) => {
    await controlled(page);
    const other = await context.newPage();
    await controlled(other);
    const original = await readFile(WORKER, "utf8");
    // Ein neuer Build, in dem sich index.html geändert hat: Der Worker lädt sie beim Install.
    const next = original.replace(
      /"revision":"[^"]*","url":"index\.html"/,
      `"revision":"neu-${Date.now()}","url":"index.html"`,
    );
    expect(next).not.toBe(original);
    /** Sucht nach der neuen Version und wartet, wie ihr Install ausgeht. */
    const install = () =>
      page.evaluate(async () => {
        const registration = (await navigator.serviceWorker.getRegistration())!;
        const settled = new Promise<string>((resolve) => {
          const onFound = () => {
            const worker = registration.installing!;
            worker.addEventListener("statechange", () => resolve(worker.state), { once: true });
          };
          registration.addEventListener("updatefound", onFound, { once: true });
        });
        await registration.update();
        return settled;
      });
    const shell = /\/index\.html$/;
    try {
      // Der Server startet gerade neu. Zweimal, weil workbox-window in der ersten Minute erst das
      // zweite Update für fremd hält und danach nicht mehr zuhört; später reicht ein Fehlschlag.
      await context.route(shell, (route) => route.fulfill({ status: 502 }));
      await writeWorker(next);
      expect(await install()).toBe("redundant");
      expect(await install()).toBe("redundant");
      // Der Server steht wieder: Die nächste Suche installiert dieselbe Version.
      await context.unroute(shell);
      expect(await install()).toBe("installed");
      const bannerIn = (tab: Page) =>
        tab.getByRole("status").filter({ hasText: "Eine neue Version von Kontext ist da." });
      await expect(bannerIn(page)).toBeVisible();
      await expect(bannerIn(other)).toBeVisible();
      // „Neu laden“ in einem Tab lädt auch den anderen neu.
      const reloaded = Promise.all([page.waitForEvent("load"), other.waitForEvent("load")]);
      await bannerIn(page).getByRole("button", { name: "Neu laden" }).click();
      await reloaded;
      await expect(bannerIn(page)).toHaveCount(0);
      await expect(bannerIn(other)).toHaveCount(0);
    } finally {
      await writeWorker(original);
      await other.close();
    }
  });

  test("nimmt geteilte Dateien für eine neue Mail an", async ({ page }) => {
    await controlled(page);
    const kept = await page.evaluate(async () => {
      const form = new FormData();
      form.append("title", "Schaden Bad");
      form.append("text", "Foto vom Wasserschaden");
      form.append("files", new File(["bild"], "schaden.jpg", { type: "image/jpeg" }));
      const response = await fetch("/share-target", { method: "POST", body: form });
      const cache = await caches.open("kontext-share");
      const keys = (await cache.keys()).map((key) => new URL(key.url).pathname);
      const meta = keys.find((key) => key.endsWith("/meta"));
      return {
        redirected: response.url,
        keys,
        meta: meta ? await (await cache.match(meta))!.json() : null,
      };
    });
    expect(kept.redirected).toMatch(/\/compose\?shared=|\/login/);
    expect(kept.meta).toEqual({
      title: "Schaden Bad",
      text: "Foto vom Wasserschaden",
      url: "",
      files: 1,
    });
    expect(kept.keys.some((key) => key.endsWith("/0"))).toBe(true);
  });
});

test.describe("App (PWA): neue Version", () => {
  // Der Server nimmt Anmeldungen nur von seiner öffentlichen Adresse an; Vite liefert dort dist/ aus.
  test.use({ baseURL: APP });

  test("wird von selbst angeboten, wenn die Live-Verbindung nach einem Abbruch wieder steht", async ({
    page,
  }) => {
    // Lief gerade erst eine Suche, folgt die nächste nach einer Minute (src/pwa/watch-for-updates.ts).
    test.setTimeout(120_000);
    // Den Server teilen sich alle Tests: Abbruch und Rückkehr kommen von der Verbindung selbst.
    await page.addInitScript(() => {
      const scope = window as unknown as { live: EventSource[] };
      scope.live = [];
      window.EventSource = class extends EventSource {
        constructor(url: string | URL, init?: EventSourceInit) {
          super(url, init);
          scope.live.push(this);
        }
      };
    });
    const live = (event: "error" | "open") =>
      page.evaluate(
        (type) =>
          (window as unknown as { live: EventSource[] }).live
            .at(-1)
            ?.dispatchEvent(new Event(type)),
        event,
      );
    await login(page);
    await workerReady(page);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { live: EventSource[] }).live.at(-1)?.readyState),
      )
      .toBe(1);
    const original = await readFile(WORKER, "utf8");
    try {
      await writeWorker(`${original}\n// new build ${Date.now()}\n`);
      const banner = page
        .getByRole("status")
        .filter({ hasText: "Eine neue Version von Kontext ist da." });
      await live("error");
      await expect(banner).toHaveCount(0);
      await live("open");
      await expect(banner).toBeVisible({ timeout: 75_000 });
    } finally {
      await writeWorker(original);
    }
  });
});

test.describe("App (PWA): Push", () => {
  test("zeigt einen Push als Benachrichtigung, außer Kontext ist vorn", async ({
    page,
    context,
  }) => {
    await controlled(page);
    const origin = new URL(page.url()).origin;
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    // Headless Chromium shows no system notifications; the worker's wish to is recorded instead.
    const record = () =>
      worker.evaluate(() => {
        // Only what the test touches of the worker's global scope.
        const scope = self as unknown as {
          shown?: unknown[];
          registration: {
            showNotification: (
              title: string,
              options?: { body?: string; tag?: string; data?: { url?: string } },
            ) => Promise<void>;
          };
        };
        scope.shown = [];
        scope.registration.showNotification = async (title, options) => {
          scope.shown!.push({
            title,
            body: options?.body,
            tag: options?.tag,
            url: options?.data?.url,
          });
        };
      });
    const shown = () =>
      worker.evaluate(() => (self as unknown as { shown?: unknown[] }).shown ?? []);
    const cdp = await context.newCDPSession(page);
    const registrations: { registrationId: string; scopeURL: string }[] = [];
    cdp.on("ServiceWorker.workerRegistrationUpdated", (event) =>
      registrations.push(...event.registrations),
    );
    await cdp.send("ServiceWorker.enable");
    await expect.poll(() => registrations.length).toBeGreaterThan(0);
    const { registrationId } = registrations.find((r) => r.scopeURL.startsWith(origin))!;
    const deliver = (notice: object) =>
      cdp.send("ServiceWorker.deliverPushMessage", {
        origin,
        registrationId,
        data: JSON.stringify(notice),
      });

    // Kontext in front: the app shows it itself.
    await record();
    await page.bringToFront();
    await deliver({ title: "Vorn", body: "", url: "/chat", tag: "chat-vorn" });
    await page.waitForTimeout(500);
    expect(await shown()).toEqual([]);

    // Kontext not open: a system notification, leading to the message.
    await page.goto("about:blank");
    await deliver({
      title: "Jonas Weber",
      body: "Kommst du morgen früher?",
      url: "/chat?channel=c1&message=m1",
      tag: "chat-c1",
    });
    await expect.poll(shown).toEqual([
      {
        title: "Jonas Weber",
        body: "Kommst du morgen früher?",
        tag: "chat-c1",
        url: "/chat?channel=c1&message=m1",
      },
    ]);
  });
});
