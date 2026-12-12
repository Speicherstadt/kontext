import { expect, type Page, test } from "@playwright/test";
import type { BrandingView } from "../server/company/branding";
import { login } from "./helpers";

const ENTRY = "Firmenlogo";
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/**
 * The CI's Stalwart has no license, so Enterprise is played here: the edition and the branding
 * routes are answered in the page, and what the app sends is kept.
 */
const asEnterprise = async (page: Page) => {
  const saved: unknown[] = [];
  const view: BrandingView = { known: true, logo: PNG };
  await page.route("**/api/company/edition", (route) =>
    route.fulfill({ json: { edition: "enterprise" } }),
  );
  await page.route("**/api/company/branding**", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const body = request.postDataJSON() as { logo: string | null };
      saved.push(body);
      view.logo = body.logo;
    }
    await route.fulfill({ json: view });
  });
  return saved;
};

test.describe("Firmenverwaltung: Firmenlogo", () => {
  test("bleibt in Stalwart Community verborgen", async ({ page }) => {
    await login(page);
    await page.goto("/settings?section=employees");
    await expect(page.getByTestId("stalwart-edition")).toHaveText("Community (kostenlos)");
    await expect(page.getByRole("link", { name: ENTRY })).toHaveCount(0);
    await page.goto("/settings?section=company-branding");
    await expect(page.getByText("nur mit einer Lizenz für Stalwart Enterprise")).toBeVisible();
  });

  test("zeigt mit Enterprise das Logo und entfernt es", async ({ page }) => {
    const saved = await asEnterprise(page);
    await login(page);
    await page.goto("/settings");
    await page.getByRole("link", { name: ENTRY }).click();

    const logo = page.getByRole("region", { name: "Firmenlogo" });
    await expect(logo.getByRole("img", { name: "Aktuelles Firmenlogo" })).toBeVisible();
    // Stalwart 1.2.4 has no templates for its calendar mails any more.
    await expect(page.getByText("Vorlagen für Kalender-Mails")).toHaveCount(0);

    await logo.getByRole("button", { name: "Logo entfernen" }).click();
    await expect(logo.getByText("Kein Firmenlogo: Stalwart verwendet sein eigenes.")).toBeVisible();
    expect(saved).toEqual([{ logo: null }]);
  });
});

test.describe("Firmenlogo am Handy @phone", () => {
  test("verborgen in Community, mit Enterprise ohne seitliches Scrollen @phone", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/settings");
    await expect(page.getByRole("link", { name: "Mitarbeiter" })).toBeVisible();
    await expect(page.getByRole("link", { name: ENTRY })).toHaveCount(0);

    await asEnterprise(page);
    await page.goto("/settings");
    await page.getByRole("link", { name: ENTRY }).click();
    await expect(page.getByRole("region", { name: "Firmenlogo" })).toBeVisible();
    const scrolls = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(scrolls).toBe(false);
  });
});
