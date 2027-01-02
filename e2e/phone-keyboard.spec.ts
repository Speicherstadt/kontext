import { expect, type Locator, type Page, test } from "@playwright/test";
import { loginAt } from "./helpers";
import { atRest } from "./motion";

/**
 * Das iPhone legt die Tastatur über die Seite, ohne sie zu kürzen; die App passt sich selbst ein
 * (use-visible-height.ts). Chromium kennt das nicht, hier verkleinert der Test den sichtbaren
 * Ausschnitt, wie Safari ihn meldet.
 */
const VISIBLE = 500;

const openKeyboard = (page: Page) =>
  page.evaluate((height) => {
    Object.defineProperty(window.visualViewport!, "height", { value: height, configurable: true });
    window.visualViewport!.dispatchEvent(new Event("resize"));
  }, VISIBLE);

/** Tippt, wo das Feld gerade steht: `tap()` von Playwright scrollte es vorher in die Mitte. */
const tapInPlace = async (page: Page, field: Locator) => {
  const box = (await field.boundingBox())!;
  expect(box.y, "Das Feld läge sonst schon ohne Scrollen über der Tastatur").toBeGreaterThan(
    VISIBLE,
  );
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(field).toBeFocused();
};

test("Kontakt am iPhone: Das angetippte Feld bleibt über der Tastatur @phone", async ({ page }) => {
  await loginAt(page, "/contacts");
  await page.getByRole("link", { name: "Neuer Kontakt" }).click();
  const fields = page.getByRole("main").getByRole("textbox");
  await expect(page.getByLabel("Vorname")).toBeVisible();
  await atRest(page);
  const boxes = await fields.evaluateAll((all) =>
    all.map((field) => field.getBoundingClientRect().bottom),
  );
  const field = fields.nth(boxes.findLastIndex((bottom) => bottom < 700));
  await tapInPlace(page, field);
  await openKeyboard(page);
  await expect
    .poll(async () => {
      const box = (await field.boundingBox())!;
      return Math.floor(box.y + box.height);
    })
    .toBeLessThanOrEqual(VISIBLE);
});

test("Termin am iPhone: Das angetippte Feld bleibt über der Tastatur @phone", async ({ page }) => {
  await loginAt(page, "/calendar?event=new");
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("Teilnehmer", { exact: true });
  await expect(field).toBeInViewport({ ratio: 1 });
  await atRest(page);
  await tapInPlace(page, field);
  await openKeyboard(page);

  await expect.poll(async () => (await dialog.boundingBox())!.height).toBeLessThan(VISIBLE);
  const actions = (await dialog.locator("[data-dialog-actions]").boundingBox())!;
  const box = (await field.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual((await dialog.boundingBox())!.y);
  expect(box.y + box.height, "Feld über den Aktionen").toBeLessThanOrEqual(actions.y);
  expect(actions.y + actions.height, "Aktionen über der Tastatur").toBeLessThanOrEqual(VISIBLE);
});

/** Der Editor der Signatur steht in der Seite, ohne den Rahmen der Mail, der selbst nachscrollt. */
test("Signatur am iPhone: Die Schreibmarke bleibt über der Tastatur @phone", async ({ page }) => {
  await loginAt(page, "/settings?section=signature");
  const field = page.getByRole("textbox", { name: /^Signatur / }).last();
  await expect(field).toBeVisible();
  await atRest(page);
  await field.evaluate((editor) => editor.scrollIntoView({ block: "end" }));
  await tapInPlace(page, field);
  await openKeyboard(page);
  await expect
    .poll(async () => {
      const line = (await field.locator("p").last().boundingBox())!;
      return Math.floor(line.y + line.height);
    })
    .toBeLessThanOrEqual(VISIBLE);
});
