import { expect, type Page, test } from "@playwright/test";
import { address, login } from "./helpers";

/** Ein Zeichen im Arbeitsspeicher der Seite: Nur ein neues Laden nimmt es mit. */
const leaveMark = (page: Page) => page.evaluate(() => void Object.assign(window, { mark: true }));
const hasMark = (page: Page) => page.evaluate(() => "mark" in window);

const signOut = async (page: Page) => {
  await page
    .getByRole("button", { name: address("jonas") })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
};

test.describe("Abmelden", () => {
  test("beginnt mit einer neuen Seite, auch in den anderen Tabs", async ({ page, context }) => {
    await login(page);
    const other = await context.newPage();
    await other.goto("/mail");
    await expect(other).toHaveURL(/\/mail\//);
    await leaveMark(page);
    await leaveMark(other);
    await signOut(page);
    for (const tab of [page, other]) {
      await expect(tab).toHaveURL(/\/login/);
      await expect(tab.getByLabel("Passwort")).toBeVisible();
      expect(await hasMark(tab)).toBe(false);
    }
  });

  test("zeigt die Anmeldung auch, wenn der Server nicht antwortet", async ({ page }) => {
    await login(page);
    await leaveMark(page);
    await page.route("**/api/auth/sign-out", (route) => route.abort());
    await signOut(page);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByLabel("Passwort")).toBeVisible();
    expect(await hasMark(page)).toBe(false);
  });
});
