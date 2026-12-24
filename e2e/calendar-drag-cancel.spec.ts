import { expect, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { choose, login, unique } from "./helpers";

/** Legt für morgen um 10:00 einen Termin an und gibt seinen Block im Zeitraster zurück. */
const eventAtTen = async (page: Page, title: string, repeat = false) => {
  const day = berlinDay(1);
  await page.goto(`/calendar?date=${day}&view=day&event=new&start=${day}T10:00`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titel").fill(title);
  if (repeat) await choose(dialog.getByLabel("Wiederholen"), "Täglich");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toHaveCount(0);
  const block = page.locator(`[data-day="${day}"]`).getByRole("link", { name: new RegExp(title) });
  await expect(block).toContainText("10:00–11:00");
  return block;
};

/** Zählt, wie oft die App ab jetzt einen Termin speichert. */
const countSaves = (page: Page) => {
  const saves: string[] = [];
  page.on("request", (request) => {
    const body = request.postData() ?? "";
    if (body.includes("CalendarEvent/set")) saves.push(body);
  });
  return saves;
};

test.describe("Ziehen im Kalender abbrechen", () => {
  for (const repeat of [false, true]) {
    test(`Escape lässt ${repeat ? "das Vorkommen einer Serie" : "den Termin"}, wo es war, und öffnet nichts`, async ({
      page,
    }) => {
      await login(page);
      const block = await eventAtTen(page, unique("Abbruch"), repeat);
      const saves = countSaves(page);
      const url = page.url();
      const box = (await block.boundingBox())!;
      const x = box.x + box.width / 2;
      const preview = page.getByTestId("drag-preview");

      // Verschieben, dann die Unterkante; losgelassen wird auch wieder über dem Termin selbst.
      for (const { from, to, shown } of [
        { from: box.y + 10, to: box.y + 66, shown: "11:00–12:00" },
        { from: box.y + box.height - 3, to: box.y + box.height + 27, shown: "10:00–11:30" },
      ]) {
        for (const drop of [to, box.y + 20]) {
          await page.mouse.move(x, from);
          await page.mouse.down();
          await page.mouse.move(x, to, { steps: 4 });
          await expect(preview).toContainText(shown);
          await page.keyboard.press("Escape");
          await expect(preview).toHaveCount(0);
          await expect(block).toContainText("10:00–11:00");
          await page.mouse.move(x, drop, { steps: 2 });
          await page.mouse.up();
          await expect(preview).toHaveCount(0);
        }
      }
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(page.url()).toBe(url);

      // Der nächste Klick öffnet den Termin wieder wie gewohnt.
      await block.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(saves).toEqual([]);
    });
  }

  test("ein Stift verschiebt keinen Termin", async ({ page }) => {
    await login(page);
    const block = await eventAtTen(page, unique("Stift"));
    const saves = countSaves(page);
    const box = (await block.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", y: number) =>
      cdp.send("Input.dispatchMouseEvent", {
        type,
        x: box.x + box.width / 2,
        y,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
        pointerType: "pen",
      });
    await pen("mousePressed", box.y + 10);
    await pen("mouseMoved", box.y + 40);
    await pen("mouseMoved", box.y + 66);
    await expect(page.getByTestId("drag-preview")).toHaveCount(0);
    await pen("mouseReleased", box.y + 66);
    await expect(block).toContainText("10:00–11:00");
    expect(saves).toEqual([]);
  });

  test("ein Finger auf einem Termin scrollt das Raster @phone", async ({ page }) => {
    await login(page);
    const block = await eventAtTen(page, unique("Finger"));
    const saves = countSaves(page);
    const before = (await block.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const x = before.x + before.width / 2;
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x, y }],
      });
    await touch("touchStart", before.y + 30);
    for (const up of [20, 40, 60, 80, 100]) await touch("touchMove", before.y + 30 - up);
    await touch("touchEnd");
    await expect.poll(async () => (await block.boundingBox())!.y).toBeLessThan(before.y - 40);
    await expect(block).toContainText("10:00–11:00");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(saves).toEqual([]);
  });
});
