import { expect, type Page, test } from "@playwright/test";
import { inboxSubjects, login, unique } from "./helpers";

/** A new mail with the address of Max typed in and made a chip with Enter. */
const toMax = async (page: Page) => {
  await page.goto("/compose");
  const to = page.getByRole("combobox", { name: "An" });
  await to.fill("max@weber-haustechnik.test");
  await to.press("Enter");
  await expect(page.getByRole("button", { name: /Max.* entfernen/ })).toBeVisible();
  return to;
};

test.describe("Mail ohne Betreff oder Text", () => {
  test.beforeEach(async ({ page }) => login(page));

  test("Enter geht von Feld zu Feld, statt zu senden", async ({ page }) => {
    const to = await toMax(page);
    await to.press("Enter");
    const subject = page.getByLabel("Betreff");
    await expect(subject).toBeFocused();
    await subject.press("Enter");
    await expect(page.getByRole("textbox", { name: "Ihre Nachricht …" })).toBeFocused();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page).toHaveURL(/compose/);
  });

  test("fragt vor dem Senden, führt ins leere Feld und sendet auf Wunsch @phone", async ({
    page,
  }) => {
    await toMax(page);
    const send = page.getByRole("button", { name: "Senden", exact: true });
    await send.click();
    await expect(
      page.getByRole("alertdialog", { name: "Ohne Betreff und Text senden?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Abbrechen" }).click();
    const subject = page.getByLabel("Betreff");
    await expect(subject).toBeFocused();

    const title = unique("Nur Betreff");
    await subject.fill(title);
    await subject.press("ControlOrMeta+Enter");
    await expect(page.getByRole("alertdialog", { name: "Ohne Text senden?" })).toBeVisible();
    await page.getByRole("button", { name: "Trotzdem senden" }).click();
    await expect(page.getByRole("status")).toHaveText("Mail gesendet");
    await expect.poll(() => inboxSubjects("max")).toContain(title);
  });

  test("fragt nicht, wenn es in den Einstellungen aus ist", async ({ page }) => {
    await page.goto("/settings?section=appearance");
    await page.getByRole("switch", { name: /ohne Betreff oder Text nachfragen/ }).click();
    await toMax(page);
    const title = unique("Ohne Rückfrage");
    await page.getByLabel("Betreff").fill(title);
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Mail gesendet");
  });
});
