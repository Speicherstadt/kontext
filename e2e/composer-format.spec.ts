import { expect, type Page, test } from "@playwright/test";
import { login } from "./helpers";

/** Pastes as the browser does when only plain text is copied, e.g. a chat's Markdown answer. */
const pasteText = (page: Page, text: string) =>
  page.evaluate((plain) => {
    const data = new DataTransfer();
    data.setData("text/plain", plain);
    const event = new ClipboardEvent("paste", {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    });
    document.activeElement?.dispatchEvent(event);
  }, text);

test.describe("Neue Mail: Einfügen und Einrücken", () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto("/compose");
  });

  test("macht aus eingefügtem Text mit Spiegelstrichen eine Liste", async ({ page }) => {
    const text = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await text.click();
    await pasteText(
      page,
      "Hallo Stefan,\n\nWas es schon gibt:\n\n- Kontostand\n- Vorschau\n\nViele Grüße\nTristan",
    );
    await expect(text.locator("ul > li")).toHaveText(["Kontostand", "Vorschau"]);
    await expect(text.locator("p", { hasText: "Viele Grüße" })).toContainText("Tristan");
    await expect(text.locator("p", { hasText: "Viele Grüße" }).locator("br")).toHaveCount(1);
  });

  test("rückt einen Absatz ein und wieder aus, und einen Listenpunkt eine Ebene tiefer", async ({
    page,
  }) => {
    const text = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await text.click();
    await page.keyboard.type("Absatz");
    await page.getByRole("button", { name: "Einrücken" }).click();
    await expect(text.locator("p").first()).toHaveAttribute("style", /margin-left: 40px/);
    await page.getByRole("button", { name: "Ausrücken" }).click();
    await expect(text.locator("p").first()).not.toHaveAttribute("style", /margin-left/);

    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Aufzählung" }).click();
    await page.keyboard.type("eins");
    await page.keyboard.press("Enter");
    await page.keyboard.type("zwei");
    await page.getByRole("button", { name: "Einrücken" }).click();
    await expect(text.locator("ul ul > li")).toHaveText("zwei");
  });
});
