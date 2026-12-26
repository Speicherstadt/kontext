import { expect, type Page, test } from "@playwright/test";
import { choose, login } from "./helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";

const UNLOCKED = "Ihr Schlüssel ist entsperrt.";
const LOCKED = "Ihr Schlüssel ist gesperrt.";

const ownCard = (page: Page) => page.getByRole("region", { name: "Mein Schlüssel" });

/**
 * Entsperrt den Schlüssel in den Einstellungen: „Passphrase ändern“ öffnet ihn mit der bisherigen
 * und lässt ihn entsperrt, wie das Entsperren an einer Mail.
 */
const unlockInSettings = async (page: Page) => {
  await ownCard(page).getByRole("button", { name: "Passphrase ändern" }).click();
  const dialog = page.getByRole("dialog", { name: "Passphrase ändern" });
  await dialog.getByLabel("Bisherige Passphrase").fill(PASSPHRASE);
  await dialog.getByLabel("Neue Passphrase").fill(PASSPHRASE);
  await dialog.getByLabel("Passphrase wiederholen").fill(PASSPHRASE);
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(ownCard(page)).toContainText(UNLOCKED);
};

/** Was dieses Gerät vom Schlüssel behält (src/lib/kept-key-store.ts), aus IndexedDB gelesen. */
const keptInBrowser = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ extractable: boolean; until: number | null } | null>((resolve, reject) => {
        const open = indexedDB.open("kontext-kept-key", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("keys");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const read = open.result.transaction("keys").objectStore("keys").get("pgp");
          read.onerror = () => reject(read.error);
          read.onsuccess = () => {
            const record = read.result;
            open.result.close();
            resolve(
              record ? { extractable: record.wrapKey.extractable, until: record.until } : null,
            );
          };
        };
      }),
  );

const openEncryptionSettings = async (page: Page) => {
  await page.goto("/settings?section=encryption");
  await expect(ownCard(page)).toBeVisible();
};

test.describe("Verschlüsselung: entsperrt lassen", () => {
  test("Standard bis zum Neuladen; mit 8 Stunden offen nach dem Neuladen und im neuen Tab, bis „Jetzt sperren“", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await login(page);
    await giveKey(page, "jonas");
    await openEncryptionSettings(page);
    const keepFor = ownCard(page).getByRole("combobox", { name: "Entsperrt lassen" });
    await expect(keepFor).toContainText("Bis zum Neuladen");

    // Standard: nichts wird behalten, nach dem Neuladen ist er gesperrt.
    await unlockInSettings(page);
    expect(await keptInBrowser(page)).toBeNull();
    await page.reload();
    await expect(ownCard(page)).toContainText(LOCKED);

    // 8 Stunden: der AES-Schlüssel liegt nicht exportierbar in IndexedDB, mit Frist.
    await choose(keepFor, "8 Stunden");
    await unlockInSettings(page);
    await expect.poll(() => keptInBrowser(page)).not.toBeNull();
    const kept = (await keptInBrowser(page))!;
    expect(kept.extractable).toBe(false);
    expect(kept.until).toBeGreaterThan(Date.now() + 7.9 * 60 * 60 * 1000);

    await page.reload();
    await expect(ownCard(page)).toContainText(UNLOCKED);
    await expect(keepFor).toContainText("8 Stunden");

    const other = await context.newPage();
    await openEncryptionSettings(other);
    await expect(ownCard(other)).toContainText(UNLOCKED);

    // „Jetzt sperren“ sperrt beide Tabs und lässt nichts in IndexedDB.
    await ownCard(page).getByRole("button", { name: "Jetzt sperren" }).click();
    await expect(ownCard(page)).toContainText(LOCKED);
    await expect(ownCard(other)).toContainText(LOCKED);
    expect(await keptInBrowser(page)).toBeNull();
    await page.reload();
    await expect(ownCard(page)).toContainText(LOCKED);
  });

  test("bis zur Abmeldung: Abmelden löscht den behaltenen Schlüssel", async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, "sandra");
    await giveKey(page, "sandra");
    await openEncryptionSettings(page);
    await choose(
      ownCard(page).getByRole("combobox", { name: "Entsperrt lassen" }),
      "Bis zur Abmeldung",
    );
    await unlockInSettings(page);
    await expect.poll(async () => (await keptInBrowser(page))?.until).toBeNull();
    expect(await keptInBrowser(page)).not.toBeNull();
    await page.reload();
    await expect(ownCard(page)).toContainText(UNLOCKED);

    await page
      .getByRole("navigation", { name: "Apps" })
      .first()
      .getByRole("button", { name: /sandra/i })
      .click();
    await page.getByRole("menuitem", { name: "Abmelden" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(await keptInBrowser(page)).toBeNull();
  });

  test("bis zur Abmeldung: ist die Sitzung beim Start schon weg, bleibt nichts liegen", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await login(page, "sandra");
    await giveKey(page, "sandra");
    await openEncryptionSettings(page);
    await choose(
      ownCard(page).getByRole("combobox", { name: "Entsperrt lassen" }),
      "Bis zur Abmeldung",
    );
    await unlockInSettings(page);
    await expect.poll(async () => (await keptInBrowser(page))?.until).toBeNull();
    expect(await keptInBrowser(page)).not.toBeNull();

    // Die Sitzung endet, ohne dass dieser Tab es merkt (abgelaufen, Cookies gelöscht).
    // Erst weg von der App: Ohne Sitzung liefe sie selbst nach /login und bräche page.goto ab.
    await page.goto("about:blank");
    await context.clearCookies();
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect.poll(() => keptInBrowser(page)).toBeNull();
  });
});

test.describe("Verschlüsselung: entsperrt lassen, ohne behaltenen Schlüssel", () => {
  // Nichts behalten: Die App fragt den eigenen Schlüssel beim Start nicht vorab. Sonst hielte sie
  // „kein Schlüssel“ fest, und ein gleich danach angelegter Schlüssel fehlte im Chat.
  test("ohne behaltenen Schlüssel fragt die App den eigenen nicht beim Start ab", async ({
    page,
  }) => {
    const ownKeyAsked: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/pgp/me") ownKeyAsked.push(request.method());
    });
    await login(page, "sandra");
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    // Die App steht; eine Abfrage beim Start käme in dieser Zeit (sie hält eine Live-Verbindung
    // offen, „networkidle“ kommt deshalb nie).
    await page.waitForTimeout(2000);
    expect(ownKeyAsked).toEqual([]);
    await giveKey(page, "sandra");
    await page.goto("/settings?section=encryption");
    await expect(ownCard(page)).toContainText(LOCKED);
  });
});
