import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { login, unique } from "./helpers";

/** Ein leerer Tag weit hinter den Testdaten, für jeden Test und jeden Versuch ein eigener. */
const emptyDay = (test: number, { retry, repeatEachIndex }: TestInfo) =>
  berlinDay(130 + 10 * repeatEachIndex + 2 * retry + test);

const scroller = (page: Page) => page.locator("[data-day]").locator("xpath=../..");
const middle = (box: { x: number; width: number }) => box.x + box.width / 2;
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

/** Wartet, bis die Termine da sind: Danach verschiebt sich das Raster nicht mehr. */
const settled = async (page: Page) => {
  await expect(page.getByRole("checkbox", { name: /anzeigen$/ }).first()).toBeVisible();
  await expect(page.getByRole("main").getByText("Lädt …")).toHaveCount(0);
};

const addEvent = async (page: Page, day: string, title: string) => {
  await page.goto(`/calendar?date=${day}&view=day&event=new&start=${day}T10:00`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titel").fill(title);
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toHaveCount(0);
  await settled(page);
  const block = page.locator("[data-day]").getByRole("link", { name: new RegExp(title) });
  await expect(block).toContainText("10:00–11:00");
  return block;
};

/** Der Zeiger über einem Knopf der Werkzeugleiste, außerhalb des Rasters und mit eigenem Zeiger. */
const expectToolbarCursor = (page: Page, cursor: string) =>
  expect(page.getByRole("link", { name: "Arbeitswoche" })).toHaveCSS("cursor", cursor);

// Gewartet wird auf das Ende des Rasters (0 oder 24 Uhr): Dort hält es an, egal wie schnell es war.
test.describe("Ziehen über den Rand des Zeitrasters", () => {
  // Niedrig: Der Anfang eines langen Zeitraums ist dann längst hinausgescrollt.
  test.use({ viewport: { width: 1440, height: 500 } });

  test("verschiebt einen Termin nach Mitternacht und ändert seine Länge bis 24 Uhr", async ({
    page,
  }, info) => {
    await login(page);
    const block = await addEvent(page, emptyDay(0, info), unique("Rand"));
    const preview = page.getByTestId("drag-preview");

    // Nach oben hinaus, bis über die Tagesköpfe.
    const start = await boxOf(block);
    const grid = await boxOf(scroller(page));
    await page.mouse.move(middle(start), start.y + 10);
    await page.mouse.down();
    await page.mouse.move(middle(start), grid.y - 20, { steps: 6 });
    await expectToolbarCursor(page, "grabbing");
    await expect(preview).toContainText("00:00–01:00");
    await page.mouse.up();
    await expect(block).toContainText("00:00–01:00");
    await expectToolbarCursor(page, "pointer");

    // Die Unterkante nach unten hinaus.
    const moved = await boxOf(block);
    await page.mouse.move(middle(moved), moved.y + moved.height - 3);
    await page.mouse.down();
    await page.mouse.move(middle(moved), grid.y + grid.height - 2, { steps: 6 });
    await expectToolbarCursor(page, "row-resize");
    await expect(preview).toContainText("00:00–24:00");
    await expect(preview.getByText("00:00–24:00")).toBeInViewport();
    await page.mouse.up();
    await expect(block).toContainText("00:00–24:00");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("zieht einen Zeitraum bis 24 Uhr auf; die Vorschau folgt auch dem Rad", async ({
    page,
  }, info) => {
    await login(page);
    await page.goto(`/calendar?date=${emptyDay(1, info)}&view=day`);
    await settled(page);
    const grid = await boxOf(scroller(page));
    const ten = await boxOf(page.getByRole("link", { name: /10:00$/ }));
    const x = middle(ten);
    const preview = page.getByTestId("new-slot-preview");

    await page.mouse.move(x, ten.y + 5);
    await page.mouse.down();
    await page.mouse.move(x, ten.y + 80, { steps: 4 });
    await expect(preview).toHaveText("10:00–11:30");
    // Zwei Stunden (56 px je Stunde) mit dem Rad, die Maus bleibt, wo sie ist.
    await page.mouse.wheel(0, 112);
    await expect(preview).toHaveText("10:00–13:30");

    await page.mouse.move(x, grid.y + grid.height - 2, { steps: 6 });
    await expectToolbarCursor(page, "row-resize");
    await expect(preview).toHaveText("10:00–24:00");
    await expect(preview.getByText("10:00–24:00")).toBeInViewport();

    // Escape beendet alles: kein Termin, der gewohnte Zeiger.
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
    await expectToolbarCursor(page, "pointer");
    await page.mouse.up();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
