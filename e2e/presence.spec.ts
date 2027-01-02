import { type Browser, expect, type Page, test } from "@playwright/test";
import { address, login } from "./helpers";

/** Max in a browser of their own; closing it takes them offline. */
const max = async (browser: Browser) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, "max");
  return { page, leave: () => context.close() };
};

const openDirectWithMax = async (page: Page) => {
  await page.getByRole("link", { name: /^Chat/ }).first().click();
  await page.getByRole("button", { name: "Neue Nachricht" }).click();
  const dialog = page.getByRole("dialog", { name: "Neue Nachricht" });
  await dialog.getByText("Max Becker").click();
  await dialog.getByRole("button", { name: "Chat beginnen" }).click();
  await expect(page.getByRole("textbox", { name: "Nachricht" })).toBeVisible();
};

test("Status am eigenen Bild setzen: andere sehen ihn sofort, auch wenn die App zu ist", async ({
  page,
  browser,
}) => {
  // Tests before this one leave windows of Max open in the same browser: then they are online.
  const others = browser.contexts().filter((context) => context !== page.context());
  await Promise.all(others.map((context) => context.close()));
  await login(page, "anna");
  await openDirectWithMax(page);
  const header = page
    .locator("header")
    .filter({ has: page.getByRole("heading", { name: "Max Becker" }) });
  await expect(header).toContainText("Offline");

  const colleague = await max(browser);
  await expect(header).toContainText("Online");

  const menu = colleague.page.getByRole("button", { name: address("max"), exact: true });
  await menu.click();
  await colleague.page.getByRole("menuitem", { name: "Abwesend" }).click();
  await colleague.page.getByRole("menuitem", { name: "Bis ich es ändere" }).click();
  await expect(header).toContainText("Abwesend");

  await menu.click();
  await expect(colleague.page.getByText("Status: Abwesend")).toBeVisible();
  await colleague.page.getByRole("menuitem", { name: "Erreichbar" }).click();
  await expect(header).toContainText("Online");

  await colleague.leave();
  await expect(header).toContainText("Offline");
});

test("Status am Handy unter „Mehr“ setzen @phone", async ({ page }) => {
  await login(page, "max");
  const more = page.getByRole("button", { name: /^Mehr/ });
  await more.click();
  await page.getByRole("menuitem", { name: "Status: Online" }).click();
  const sheet = page.getByRole("dialog", { name: "Erreichbarkeit" });
  await sheet.getByRole("combobox", { name: "Erreichbarkeit" }).click();
  await page.getByRole("option", { name: "Bitte nicht stören" }).click();
  await sheet.getByRole("button", { name: "1 Stunde" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  const entry = page.getByRole("menuitem", { name: /^Status: Bitte nicht stören bis/ });
  // On the narrowest phone the long entry still ends inside the screen.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 320, height: size?.height ?? 640 });
  await expect(entry).toBeInViewport({ ratio: 1 });
  await page.setViewportSize(size ?? { width: 412, height: 839 });
  await entry.click();
  await sheet.getByRole("combobox", { name: "Erreichbarkeit" }).click();
  await page.getByRole("option", { name: "Erreichbar" }).click();
  await expect(sheet.getByRole("button", { name: "1 Stunde" })).toHaveCount(0);
});
