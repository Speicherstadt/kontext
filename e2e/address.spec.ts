import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test.describe("Adresse", () => {
  test("ein ungültiger Wert öffnet die Ansicht mit ihrem Standard statt der Fehlerseite", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/calendar?view=list&date=2026-11-02");
    await expect(page.locator('[data-day="2026-11-02"]').first()).toBeVisible();
    await expect(page.getByText("Something went wrong!")).toHaveCount(0);
  });
});
