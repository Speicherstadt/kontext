/** Ziehen zum Aktualisieren in der Mail-Liste am Handy (#783), mit echten Fingern über CDP. */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { login } from "./helpers";

type Point = { x: number; y: number };

const touch = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  return (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: Point[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
};

/** Zieht den Finger von der Mitte der Zeile aus, in Schritten, wie der Browser sie bekommt. */
const pull = async (page: Page, row: Locator, by: number, beforeRelease?: () => Promise<void>) => {
  const at = (await row.boundingBox())!;
  const x = at.x + at.width / 2;
  const y = at.y + at.height / 2;
  const finger = await touch(page);
  await finger("touchStart", [{ x, y }]);
  for (let step = 1; step <= 10; step++)
    await finger("touchMove", [{ x, y: y + (by * step) / 10 }]);
  await beforeRelease?.();
  await finger("touchEnd", []);
};

/** Beim Start laden Abfragen nach; erst nach zwei ruhigen Sekunden zählt eine neue fürs Ziehen. */
const settled = async (page: Page) => {
  let last = Date.now();
  page.on("request", (request) => {
    if (request.postData()?.includes("Email/query")) last = Date.now();
  });
  await expect.poll(() => Date.now() - last, { timeout: 20_000 }).toBeGreaterThan(2000);
};

/** Lädt die Liste durch das Ziehen, sagt sie es mindestens eine halbe Sekunde lang. */
const loading = (page: Page) => page.locator("[data-list-scroller]").getByText("Lädt …");
const staysQuiet = async (page: Page) => {
  for (let step = 0; step < 5; step++) {
    expect(await loading(page).count()).toBe(0);
    await page.waitForTimeout(100);
  }
};

test.describe("Ziehen zum Aktualisieren @phone", () => {
  const openInbox = async (page: Page) => {
    await login(page);
    const list = page.getByRole("list", { name: "Posteingang" });
    const row = list.getByRole("listitem").first();
    await expect(row).toBeVisible();
    return { list, row };
  };
  const scroller = (page: Page) => page.locator("[data-list-scroller]");

  test("weit gezogen lädt die Liste neu, ohne die Mail zu öffnen @phone", async ({ page }) => {
    const { row } = await openInbox(page);
    await settled(page);
    const before = (await row.boundingBox())!.y;
    const reload = page.waitForRequest((request) =>
      Boolean(request.postData()?.includes("Email/query")),
    );
    await pull(page, row, 200, async () => {
      expect((await row.boundingBox())!.y).toBeGreaterThan(before + 60);
      await expect(loading(page)).toHaveCount(0);
    });
    await reload;
    await expect.poll(async () => (await row.boundingBox())!.y).toBe(before);
    await expect(page).not.toHaveURL(/email=/);
  });

  test("kurz gezogen lädt sie nicht @phone", async ({ page }) => {
    const { row } = await openInbox(page);
    const before = (await row.boundingBox())!.y;
    await pull(page, row, 60);
    await staysQuiet(page);
    await expect.poll(async () => (await row.boundingBox())!.y).toBe(before);
    await expect(page).not.toHaveURL(/email=/);
  });

  test("beim Auswählen bleibt die Liste stehen @phone", async ({ page }) => {
    const { row } = await openInbox(page);
    await page.getByRole("button", { name: "Auswählen" }).click();
    const before = (await row.boundingBox())!.y;
    await pull(page, row, 200, async () => {
      expect((await row.boundingBox())!.y).toBe(before);
    });
    await staysQuiet(page);
  });

  test("mitten in der Liste scrollt derselbe Zug nur @phone", async ({ page }) => {
    const { list } = await openInbox(page);
    await scroller(page).evaluate((element) => element.scrollTo(0, 400));
    await page.waitForTimeout(300);
    await pull(page, list.getByRole("listitem").nth(4), 200);
    await staysQuiet(page);
    await expect
      .poll(() => scroller(page).evaluate((element) => element.scrollTop))
      .toBeLessThan(300);
  });
});
