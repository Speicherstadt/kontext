import { expect, type Page, test } from "@playwright/test";
import { loginAt } from "./helpers";

/**
 * Die Aktionen am Fuß eines Dialogs bleiben stehen, während der Inhalt darüber scrollt
 * (`DialogActions` in dialog.tsx). Geprüft am Termin, dem längsten Formular in einem Dialog.
 */
const openNewEvent = async (page: Page) => {
  await loginAt(page, "/calendar?event=new");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Titel")).toBeVisible();
  return dialog;
};

const checkActionsStay = async (page: Page) => {
  const dialog = await openNewEvent(page);
  const save = dialog.getByRole("button", { name: "Speichern" });
  const place = () => save.boundingBox();

  // Sonst prüfte der Test einen Dialog, der ganz auf den Schirm passt.
  await expect
    .poll(() => dialog.evaluate((sheet) => sheet.scrollHeight - sheet.clientHeight))
    .toBeGreaterThan(100);
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeInViewport({ ratio: 1 });

  const edge = (await dialog.boundingBox())!;
  /** Die letzten Pixelzeilen des Dialogs, zwischen seinen runden Ecken. */
  const bottomRows = () =>
    page.screenshot({
      clip: {
        x: Math.ceil(edge.x) + 24,
        y: Math.floor(edge.y + edge.height) - 4,
        width: Math.floor(edge.width) - 48,
        height: 4,
      },
    });

  const before = await place();
  const rowsBefore = await bottomRows();
  await dialog.evaluate((sheet) => sheet.scrollTo(0, sheet.scrollHeight));
  expect(await place()).toEqual(before);

  // Am Ende liegt nichts mehr unter den Aktionen. Sieht der Rand vorher gleich aus, schien auch da
  // nichts durch: Der Dialog steht oft auf einem halben Pixel, da blieb eine Zeile Inhalt sichtbar.
  expect((await bottomRows()).equals(rowsBefore), "Rand unter den Aktionen").toBe(true);
  const gaps = await dialog.evaluate((sheet) => {
    const actions = sheet.querySelector("[data-dialog-actions]")!;
    const last = actions.previousElementSibling!.getBoundingClientRect();
    const own = actions.getBoundingClientRect();
    return {
      above: own.top - last.bottom,
      below: sheet.getBoundingClientRect().bottom - own.bottom,
    };
  });
  expect(gaps.above).toBeGreaterThanOrEqual(4);
  expect(gaps.below).toBeLessThanOrEqual(1);
};

test("Termin: Speichern und Abbrechen bleiben beim Scrollen stehen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await checkActionsStay(page);
});

test("Termin: Speichern und Abbrechen bleiben beim Scrollen stehen @phone", async ({ page }) => {
  await checkActionsStay(page);
});

test("Termin: Die Linie über den Aktionen zeigt, dass der Inhalt darunter weitergeht", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  const dialog = await openNewEvent(page);
  const line = () =>
    dialog
      .locator("[data-dialog-actions]")
      .evaluate((actions) => getComputedStyle(actions, "::before").opacity);
  await expect.poll(line).toBe("1");
  await dialog.evaluate((sheet) => sheet.scrollTo(0, sheet.scrollHeight));
  await expect.poll(line).toBe("0");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(line, "Mit „Bewegung reduzieren“ steht sie immer").toBe("1");
});

const checkProblemInView = async (page: Page) => {
  const dialog = await openNewEvent(page);
  await dialog.getByRole("button", { name: "Speichern" }).click();
  // Ohne Scrollen: Wer oben speichert, soll sehen, warum nichts gespeichert ist.
  await expect(dialog.getByRole("alert")).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate((sheet) => sheet.scrollTop)).toBe(0);
};

test("Termin ohne Titel: Die Meldung steht bei den Aktionen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await checkProblemInView(page);
});

test("Termin ohne Titel: Die Meldung steht bei den Aktionen @phone", async ({ page }) => {
  await checkProblemInView(page);
});
