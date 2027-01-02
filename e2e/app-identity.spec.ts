/**
 * App-Name und Symbol je Instanz. Alle Tests teilen sich den Server, darum antwortet auf das Speichern und die
 * Abfrage hier die Seite; was der Server daraus macht (Manifest, Seite, Recht, Protokoll), steht in
 * server/app-identity/, server/wiring/static.test.ts und server/company/.
 */
import { expect, type Page, test } from "@playwright/test";
import type { AppIdentity } from "../src/lib/app-identity";
import { loginAt } from "./helpers";

const withOwnIdentity = async (page: Page, start: AppIdentity) => {
  const state = { identity: start };
  await page.route("**/api/app", (route) => route.fulfill({ json: state.identity }));
  await page.route("**/api/company/app", async (route) => {
    state.identity = route.request().postDataJSON() as AppIdentity;
    await route.fulfill({ json: state.identity });
  });
  return state;
};

const favicon = (page: Page) => page.locator('link[rel="icon"]');

const changeIdentity = async (page: Page) => {
  const state = await withOwnIdentity(page, { name: "Kontext", color: "gray" });
  await loginAt(page, "/admin");
  await page.getByRole("link", { name: "App-Name und Symbol" }).click();
  await expect(page.getByRole("button", { name: "Speichern" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Name" }).fill("Kontext Weber");
  await page.getByRole("button", { name: "Blau" }).click();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert");
  expect(state.identity).toEqual({ name: "Kontext Weber", color: "blue" });
  await expect(page).toHaveTitle("Kontext Weber");
  await expect(favicon(page)).toHaveAttribute("href", "/icons/blue/favicon.svg");
};

test("Name und Farbe gelten nach dem Speichern gleich im Browser-Tab", async ({ page }) => {
  await changeIdentity(page);
});

test("Die Anmeldeseite zeigt Name und Symbol der Instanz", async ({ page }) => {
  await withOwnIdentity(page, { name: "Kontext Weber", color: "green" });
  await page.goto("/login");
  await expect(page.getByText("Kontext Weber")).toBeVisible();
  const icon = page.locator('main img[src="/icons/green/favicon.svg"]');
  await expect(icon).toBeVisible();
  expect(await icon.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page).toHaveTitle("Kontext Weber");
});

test("App-Name und Symbol am Handy, ohne seitliches Scrollen @phone", async ({ page }) => {
  await changeIdentity(page);
  const scrolls = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(scrolls).toBe(false);
});
