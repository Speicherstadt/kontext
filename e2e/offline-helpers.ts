/** Die installierte App ohne Netz (#421): installieren, was auf dem Gerät liegt, was zu sehen ist. */
import { type BrowserContext, expect, type Page } from "@playwright/test";

const DB = "kontext-offline";

export const install = (context: BrowserContext) =>
  context.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true }),
  );

/** Alles, was auf dem Gerät liegt, als Text; leer, wenn nichts da ist. */
export const onDevice = (page: Page): Promise<string> =>
  page.evaluate(async (name) => {
    const known = await indexedDB.databases();
    if (!known.some((db) => db.name === name)) return "";
    const open = indexedDB.open(name);
    await new Promise((resolve, reject) => {
      open.onsuccess = resolve;
      open.onerror = reject;
    });
    const values = open.result.transaction("values").objectStore("values").getAll();
    await new Promise((resolve) => {
      values.onsuccess = resolve;
    });
    open.result.close();
    return (values.result as string[]).join("\n");
  }, DB);

export const workerReady = async (page: Page) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
};

export const bar = (page: Page) =>
  page.getByRole("status").filter({ hasText: "Keine Verbindung." });
/** Eine Mail in HTML steht in ihrem eigenen Rahmen; in der Liste daneben steht nur die Vorschau. */
export const mailText = (page: Page, text: string) =>
  page.locator("article iframe").first().contentFrame().getByText(text);
export const row = (page: Page, subject: string) =>
  page.getByRole("link").filter({ hasText: subject });

/** Alles Rohe, was dieser Browser zu Kontext gespeichert hat: alle Datenbanken, Caches und Einträge. */
export const everythingStored = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const answer = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const databases = await Promise.all(
      (await indexedDB.databases()).map(async ({ name }) => {
        const db = await answer(indexedDB.open(name!));
        const rows = await Promise.all(
          [...db.objectStoreNames].map((store) =>
            answer(db.transaction(store).objectStore(store).getAll()),
          ),
        );
        db.close();
        return JSON.stringify(rows);
      }),
    );
    // Die Dateien der App selbst sind groß und nennen niemanden.
    const names = (await caches.keys()).filter((name) => !name.includes("precache"));
    const cached = await Promise.all(
      names.map(async (name) => {
        const cache = await caches.open(name);
        const all = await cache.matchAll();
        return (await Promise.all(all.map((response) => response.text()))).join("\n");
      }),
    );
    const entries = [localStorage, sessionStorage].map((storage) => JSON.stringify({ ...storage }));
    return [...databases, ...cached, ...entries].join("\n");
  });
