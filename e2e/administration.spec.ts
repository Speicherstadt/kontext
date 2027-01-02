/** Die Verwaltung als eigene Seite: der Weg dorthin, alte Links und was ohne das Recht geschieht. */
import { expect, type Page, test } from "@playwright/test";
import { loginAt } from "./helpers";

/**
 * Ohne das Recht: keine leere Übersicht, und ein Link auf einen Bereich sagt, was fehlt, statt ein
 * Formular zu zeigen, das sich nicht speichern lässt.
 */
const withoutTheRight = async (page: Page) => {
  await loginAt(page, "/calendar", "anna");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("link", { name: "Profil", exact: true })).toBeVisible();
  // „Zurück“ führt heraus, nicht über /admin wieder in die Einstellungen.
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar/);
  await page.goto("/settings?section=company-legal");
  await expect(page.getByText(/^Die Verwaltung ist nur für/)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Verwaltung" })).toHaveCount(0);
};

/** Die Verwaltung ist eine eigene Seite: der Weg dorthin, und alte Links führen weiter. */
const administration = async (page: Page, open: () => Promise<void>) => {
  await loginAt(page, "/mail", "jonas");
  await open();
  await expect(page).toHaveURL(/\/admin$/);
  const nav = page.getByRole("navigation", { name: "Verwaltung" });
  const people = nav.getByRole("list", { name: "Personen und Postfächer", exact: true });
  await expect(people.getByRole("link", { name: "Mitarbeiter" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Profil" })).toHaveCount(0);

  await page.goto("/settings?section=company-audit");
  await expect(page).toHaveURL(/\/admin\?section=company-audit$/);
  await expect(page.getByRole("heading", { name: "Protokoll", level: 2 })).toBeVisible();
};

test.describe("Verwaltung", () => {
  test("die Verwaltung hat einen eigenen Punkt in der Leiste", async ({ page }) => {
    const apps = page.getByRole("navigation", { name: "Apps" });
    await administration(page, () =>
      apps.getByRole("link", { name: "Verwaltung", exact: true }).click(),
    );
  });

  test("ohne das Recht führt die Adresse der Verwaltung zu den Einstellungen", async ({ page }) => {
    await withoutTheRight(page);
  });

  test("im flachen Fenster ist mit „Verwaltung“ alles in der Leiste erreichbar", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await loginAt(page, "/mail", "jonas");
    const apps = page.getByRole("navigation", { name: "Apps" });
    await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
    await apps.hover();
    await page.mouse.wheel(0, 400);
    await expect(apps.getByRole("button", { name: /^jonas@/ })).toBeInViewport({ ratio: 1 });
  });

  test("in der scrollenden Leiste ist der Fokusring ganz zu sehen", async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 320 });
    await loginAt(page, "/mail", "jonas");
    const apps = page.getByRole("navigation", { name: "Apps" });
    await expect(apps.getByRole("link", { name: "Verwaltung", exact: true })).toBeVisible();
    const focused = () =>
      page.evaluate(() => {
        const element = document.activeElement!;
        const { top, bottom } = element.getBoundingClientRect();
        const { outlineWidth, outlineOffset } = getComputedStyle(element);
        const ring = Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset);
        const bar = element.closest("nav")!.getBoundingClientRect();
        return {
          name: element.getAttribute("aria-label"),
          room: Math.min(top - ring - bar.top, bar.bottom - bottom - ring),
        };
      });
    const entries = await apps.locator("a, button").count();
    await apps.getByRole("link").first().focus();
    for (const key of ["Tab", "Shift+Tab"])
      for (let step = 1; step < entries; step++) {
        await page.keyboard.press(key);
        const { name, room } = await focused();
        expect.soft(room, `${key}: ${name}`).toBeGreaterThanOrEqual(0);
      }
  });

  test("endet die Sitzung in der Verwaltung, führt die Anmeldung dorthin zurück", async ({
    page,
  }) => {
    await loginAt(page, "/admin", "jonas");
    await page.getByRole("button", { name: /anna@/ }).click();
    const dialog = page.getByRole("dialog", { name: "Mitarbeiter bearbeiten" });
    await page.context().clearCookies();
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page).toHaveURL(/\/login\?redirect=%2Fadmin$/);
  });

  test("ohne das Recht fehlt die Verwaltung in der Leiste", async ({ page }) => {
    const asked = page.waitForResponse("**/api/company/me");
    await loginAt(page, "/settings", "anna");
    await asked;
    await expect(page.getByRole("link", { name: "Einstellungen", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Verwaltung", exact: true })).toHaveCount(0);
  });
});

test.describe("Verwaltung am Handy @phone", () => {
  test("ohne das Recht führt die Adresse der Verwaltung zu den Einstellungen @phone", async ({
    page,
  }) => {
    await withoutTheRight(page);
  });

  test("die Verwaltung ist nicht leer, wenn der Server gerade nicht antwortet @phone", async ({
    page,
  }) => {
    await page.route("**/api/company/me", (route) => route.fulfill({ status: 502, body: "" }));
    await loginAt(page, "/admin", "jonas");
    await expect(page.getByRole("link", { name: "Mitarbeiter" })).toBeVisible();
  });

  test("„Mehr“ zeigt „Abmelden“ ganz, auch mit „Verwaltung“ @phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await loginAt(page, "/mail", "jonas");
    await page.getByRole("button", { name: /^Mehr/ }).click();
    await expect(page.getByRole("menuitem", { name: "Verwaltung", exact: true })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Abmelden" })).toBeInViewport({ ratio: 0.99 });
  });

  test("die Verwaltung steht unter „Mehr“ @phone", async ({ page }) => {
    await administration(page, async () => {
      await page.getByRole("button", { name: /^Mehr/ }).click();
      await page.getByRole("menuitem", { name: "Verwaltung", exact: true }).click();
    });
  });
});
