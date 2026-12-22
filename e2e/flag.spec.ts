import { expect, test } from "@playwright/test";
import { addMail, findMail, login, removeMails, unique } from "./helpers";

const USER = "max";

test.describe("Mail markieren", () => {
  test("Max markiert eine Mail: die ganze Zeile ist getönt und trägt die Flagge", async ({
    page,
  }) => {
    const subject = unique("Rückruf Heizung");
    await addMail(USER, USER, subject);
    await login(page, USER);
    try {
      const row = page
        .getByRole("list", { name: "Posteingang" })
        .getByRole("listitem")
        .filter({ hasText: subject });
      await row.getByText(subject).click();
      await page.getByRole("button", { name: "Markieren", exact: true }).click();
      await expect
        .poll(async () => (await findMail(USER, subject))?.keywords)
        .toContain("$flagged");

      // Offen und markiert: der dunklere Ton (--flag-strong), mit der Flagge.
      const line = row.locator(".group").first();
      await expect(line).toHaveCSS("background-color", "rgb(255, 235, 194)");
      await expect(row.getByLabel("Markiert")).toBeVisible();

      await page.getByRole("button", { name: "Markierung entfernen" }).click();
      await expect(row.getByLabel("Markiert")).toHaveCount(0);
      await expect(line).not.toHaveCSS("background-color", "rgb(255, 235, 194)");
    } finally {
      await removeMails(USER, USER, [subject]);
    }
  });
});
