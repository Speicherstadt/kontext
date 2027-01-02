import { expect, type Locator, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { choose, loginAt, unique } from "./helpers";
import { atRest } from "./motion";

/**
 * Die Aktionen am Fuß eines Dialogs bleiben stehen, während der Inhalt darüber scrollt
 * (`DialogActions` in dialog.tsx). Geprüft am Termin, dem längsten Formular in einem Dialog.
 */
const openNewEvent = async (page: Page) => {
  await loginAt(page, "/calendar?event=new");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Titel")).toBeVisible();
  await atRest(page);
  return dialog;
};

/**
 * Die letzten Pixelzeilen des Dialogs, zwischen seinen runden Ecken. Aus einem Bild der ganzen Seite:
 * Mit `clip` zeichnet Chromium neu, und was sonst durchscheint, fehlt.
 */
const bottomRows = async (page: Page, dialog: Locator) => {
  const edge = (await dialog.boundingBox())!;
  const png = await page.screenshot();
  return page.evaluate(
    async ({ base64, x, bottom, width }) => {
      const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const scale = bitmap.width / window.innerWidth;
      const rows = 4 * scale;
      return context
        .getImageData(x * scale, Math.floor(bottom * scale) - rows, width * scale, rows)
        .data.join();
    },
    {
      base64: png.toString("base64"),
      x: Math.ceil(edge.x) + 24,
      bottom: edge.y + edge.height,
      width: Math.floor(edge.width) - 48,
    },
  );
};

const checkActionsStay = async (page: Page) => {
  const dialog = await openNewEvent(page);
  const save = dialog.getByRole("button", { name: "Speichern" });
  const place = async () => (await save.boundingBox())!.y;

  // Sonst prüfte der Test einen Dialog, der ganz auf den Schirm passt.
  await expect
    .poll(() => dialog.evaluate((sheet) => sheet.scrollHeight - sheet.clientHeight))
    .toBeGreaterThan(100);
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeInViewport({ ratio: 1 });

  const before = await place();
  const rowsBefore = await bottomRows(page, dialog);
  await dialog.evaluate((sheet) => sheet.scrollTo(0, sheet.scrollHeight));
  // Am Ende gleicht Chromium Bruchteile eines Pixels aus.
  expect(Math.abs((await place()) - before)).toBeLessThan(0.5);

  // Am Ende liegt nichts mehr unter den Aktionen. Sieht der Rand vorher gleich aus, schien auch da
  // nichts durch: Der Dialog steht oft auf einem halben Pixel, da blieb eine Zeile Inhalt sichtbar.
  expect((await bottomRows(page, dialog)) === rowsBefore, "Rand unter den Aktionen").toBe(true);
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
  // Der Rahmen (1 px) und höchstens ein Bruchteil.
  expect(gaps.below).toBeLessThan(1.5);
};

// Je nach Höhe liegt der untere Rand auf einem anderen Bruchteil eines Pixels; bei einer ungeraden läge
// auch die Mitte auf einem halben.
for (const height of [640, 641, 644])
  test(`Termin: Speichern und Abbrechen bleiben beim Scrollen stehen (${height} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height });
    await checkActionsStay(page);
  });

test("Termin: Speichern und Abbrechen bleiben beim Scrollen stehen @phone", async ({ page }) => {
  await checkActionsStay(page);
});

test("Termin: Der Fokus auf „Speichern“ lässt die Stelle im Formular stehen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  const dialog = await openNewEvent(page);
  const save = dialog.getByRole("button", { name: "Speichern" });
  await save.focus();
  await expect(save).toBeFocused();
  expect(await dialog.evaluate((sheet) => sheet.scrollTop)).toBe(0);
});

/** Legt einen Termin an und öffnet ihn in der Liste; aus einer Serie den zweiten. */
const openEvent = async (page: Page, repeat?: string) => {
  const title = unique("Wartung");
  await loginAt(page, `/calendar?date=${berlinDay(1)}&event=new&start=${berlinDay(1)}T08:00`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titel").fill(title);
  if (repeat) await choose(dialog.getByLabel("Wiederholen"), repeat);
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toHaveCount(0);

  await page.goto(`/calendar?date=${berlinDay(1)}&view=agenda`);
  const entries = page.getByRole("list", { name: "Liste" }).getByText(title);
  await entries.nth(repeat ? 1 : 0).click();
  await expect(dialog.getByRole("button", { name: "Bearbeiten" })).toBeVisible();
  await atRest(page);
  return dialog;
};

/** „Löschen“ ganz links, „Bearbeiten“ ganz rechts in der letzten Reihe (DESIGN.md, „Dialoge“). */
const checkEventActions = async (page: Page, rows: number, repeat?: string) => {
  const dialog = await openEvent(page, repeat);
  const actions = dialog.locator("[data-dialog-actions]");
  const inner = await actions.evaluate((bar) => {
    const { left, right } = bar.getBoundingClientRect();
    const { paddingLeft, paddingRight } = getComputedStyle(bar);
    return {
      left: left + Number.parseFloat(paddingLeft),
      right: right - Number.parseFloat(paddingRight),
    };
  });
  const remove = (await actions.getByRole("button", { name: /löschen$/i }).boundingBox())!;
  const edit = (await actions.getByRole("button", { name: "Bearbeiten" }).boundingBox())!;
  expect(Math.abs(remove.x - inner.left), "Löschen links").toBeLessThan(1);
  expect(Math.abs(edit.x + edit.width - inner.right), "Bearbeiten rechts").toBeLessThan(1);
  const buttons = await actions
    .getByRole("button")
    .evaluateAll((all) => all.map((button) => button.getBoundingClientRect().top));
  expect(new Set(buttons).size, "Reihen").toBe(rows);
  return dialog;
};

for (const [what, repeat] of [
  ["Einzelner Termin", undefined],
  ["Termin einer Serie", "Wöchentlich"],
] as const) {
  test(`${what}: Löschen links, Bearbeiten rechts, in einer Reihe`, async ({ page }) => {
    await checkEventActions(page, 1, repeat);
  });

  test(`${what}: Löschen links, Bearbeiten rechts, in zwei Reihen @phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await checkEventActions(page, 2, repeat);
  });
}

test("Termin einer Serie: „Löschen“ öffnet mit der Tastatur ein Menü", async ({ page }) => {
  const dialog = await openEvent(page, "Wöchentlich");
  const remove = dialog.getByRole("button", { name: "Löschen", exact: true });
  await remove.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu", { name: "Löschen" });
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Nur diesen Termin löschen",
    "Diesen und alle folgenden löschen",
    "Serie löschen",
  ]);
  // Escape schließt nur das Menü.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(remove).toBeFocused();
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

  await page.emulateMedia({ forcedColors: "active" });
  const border = await dialog
    .locator("[data-dialog-actions]")
    .evaluate((actions) => getComputedStyle(actions, "::before").borderTopWidth);
  expect(border, "Eine Fläche fiele mit erzwungenen Farben weg").toBe("1px");

  await page.emulateMedia({ forcedColors: "none", reducedMotion: "reduce" });
  await expect.poll(line, "Mit „Bewegung reduzieren“ steht sie immer").toBe("1");
});

test("Termin bei 400 % Zoom: In einem so niedrigen Fenster scrollen die Aktionen mit", async ({
  page,
}) => {
  // 1280 × 1024 bei 400 % (WCAG 1.4.10): Eine stehende Leiste ließe hier kaum Platz für den Inhalt.
  await page.setViewportSize({ width: 320, height: 256 });
  const dialog = await openNewEvent(page);
  const save = dialog.getByRole("button", { name: "Speichern" });
  await expect(save).not.toBeInViewport();
  await dialog.evaluate((sheet) => sheet.scrollTo(0, sheet.scrollHeight));
  await expect(save).toBeInViewport({ ratio: 1 });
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

/**
 * Mit „Regel löschen“ und einer Meldung ist die Leiste am Handy höher als sonst (143 px). Ein Feld hält
 * beim Fokus trotzdem Abstand zu ihr, sonst bediente man es, ohne es zu sehen (WCAG 2.2, 2.4.11).
 */
test("Regel mit Meldung: Die Aktionen verdecken kein Feld mit Fokus @phone", async ({ page }) => {
  // So viel bleibt auf einem iPhone zwischen den Leisten von Safari.
  await page.setViewportSize({ width: 393, height: 660 });
  const word = unique("Lieferschein");
  await loginAt(page, "/settings?section=rules", "max");
  await page.getByRole("button", { name: "Neue Regel" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Wert").fill(word);
  await dialog.getByLabel("Als gelesen markieren").check();
  await dialog.getByRole("button", { name: "Regel speichern" }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("button", { name: new RegExp(word) }).click();
  try {
    await atRest(page);
    await dialog.getByLabel("Wert").fill("");
    await dialog.getByRole("button", { name: "Regel speichern" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    const actions = dialog.locator("[data-dialog-actions]");
    const field = dialog.getByLabel("Aufgabe anlegen");
    const hidden = async () => {
      const box = (await field.boundingBox())!;
      return box.y + box.height - (await actions.boundingBox())!.y;
    };
    // Das Feld liegt knapp unter der Oberkante der Leiste, dann kommt der Fokus dorthin.
    const before = (await hidden()) - 20;
    await dialog.evaluate((sheet, by) => sheet.scrollBy(0, by), before);
    expect(Math.abs((await hidden()) - 20), "Ausgangslage").toBeLessThan(1);
    await field.focus();
    expect(await hidden(), "So viel verdeckt die Leiste vom Feld").toBeLessThanOrEqual(0);
  } finally {
    await dialog.getByRole("button", { name: "Regel löschen" }).click();
    await dialog.getByRole("button", { name: "Wirklich löschen?" }).click();
    await expect(dialog).toHaveCount(0);
  }
});
