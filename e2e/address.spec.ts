import { expect, type Page, test } from "@playwright/test";
import { login } from "./helpers";

/** Kalender mit einer Ansicht, die es nicht gibt: Desktop zeigt die Woche, das Handy den Tag. */
const opensWithDefault = async (page: Page) => {
  await login(page);
  await page.goto("/calendar?view=list&date=2026-11-02");
  await expect(page.locator('[data-day="2026-11-02"]').first()).toBeVisible();
  await expect(page.getByText("Something went wrong!")).toHaveCount(0);
};

test.describe("Adresse", () => {
  test("ein ungültiger Wert öffnet die Ansicht mit ihrem Standard statt der Fehlerseite", async ({
    page,
  }) => {
    await opensWithDefault(page);
  });

  test("ein ungültiger Wert öffnet auf dem Handy die Ansicht mit ihrem Standard @phone", async ({
    page,
  }) => {
    await opensWithDefault(page);
  });
});
