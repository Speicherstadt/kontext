import { expect, type Locator, type Page, test } from "@playwright/test";
import { login } from "./helpers";

/** Der Bereich, der eine Liste scrollt: am Handy samt Kopf, am Desktop nur die Zeilen (#604). */
const scrollerOf = async (list: Locator) =>
  (await list.evaluateHandle((element) => {
    const scrolls = (at: Element) =>
      /auto|scroll/.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight;
    const up = (at: Element | null): Element =>
      !at || scrolls(at) ? (at ?? document.body) : up(at.parentElement);
    return up(element.parentElement);
  }))!;

/** In kleinen Schritten wie ein Finger, damit die Zeilen unterwegs gemessen werden. */
const scrollDown = async (page: Page, list: Locator, by: number) => {
  const scroller = await scrollerOf(list);
  for (let step = 0; step < by / 100; step++) {
    await scroller.evaluate((element) => element.scrollBy(0, 100));
    await page.waitForTimeout(40);
  }
  return scroller;
};

/** Der Posteingang von Jonas aus dem Seed ist länger als ein Handy. */
const openInbox = async (page: Page) => {
  await login(page);
  const list = page.getByRole("list", { name: "Posteingang" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  return list;
};

const mailHead = (page: Page) => [
  page.getByRole("heading", { name: "Posteingang" }),
  page.getByRole("combobox", { name: "Suchen", exact: true }),
  page.getByRole("link", { name: "Ungelesen", exact: true }),
];

const headScrollsAway = async (page: Page) => {
  const list = await openInbox(page);
  for (const part of mailHead(page)) await expect(part).toBeInViewport({ ratio: 1 });
  const scroller = await scrollDown(page, list, 500);
  for (const part of mailHead(page)) await expect(part).not.toBeInViewport();
  // Die Zeilen füllen den Platz bis an den oberen Rand, ohne Lücke.
  const covered = await scroller.evaluate((element) => {
    const { left, top, width } = element.getBoundingClientRect();
    return Boolean(document.elementFromPoint(left + width / 2, top + 4)?.closest("li"));
  });
  expect(covered).toBe(true);
  await scroller.evaluate((element) => element.scrollTo(0, 0));
  for (const part of mailHead(page)) await expect(part).toBeInViewport({ ratio: 1 });
};

test.describe("Kopf der Mail-Liste am Handy @phone", () => {
  test("scrollt mit den Mails weg und ist oben wieder da", async ({ page }) => {
    await headScrollsAway(page);
  });

  test("die Auswahl-Leiste bleibt beim Scrollen stehen, die Zeilen springen nicht", async ({
    page,
  }) => {
    const list = await openInbox(page);
    const scroller = await scrollDown(page, list, 500);
    const index = await scroller.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const at = document.elementFromPoint(left + width / 2, top + height / 2);
      return at?.closest("li")?.dataset.index;
    });
    const line = list.locator(`li[data-index="${index}"]`);
    const before = (await line.boundingBox())!;
    const press = { pointerType: "touch", isPrimary: true, clientX: 200, clientY: before.y + 30 };
    await line.getByRole("link").first().dispatchEvent("pointerdown", press);
    await expect(page.getByText("1 ausgewählt")).toBeInViewport({ ratio: 1 });
    await line.getByRole("link").first().dispatchEvent("pointerup", press);
    await expect(page.getByRole("button", { name: "Archivieren" })).toBeInViewport({ ratio: 1 });
    expect((await line.boundingBox())!.y).toBe(before.y);
    await scroller.evaluate((element) => element.scrollBy(0, 100));
    // Bedienbar, nicht unter den Zeilen.
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.getByText("1 ausgewählt")).toBeHidden();
  });

  test("das Suchfeld bleibt beim Tippen im Bild", async ({ page }) => {
    const list = await openInbox(page);
    await scrollDown(page, list, 100);
    const field = page.getByRole("combobox", { name: "Suchen", exact: true });
    await field.focus();
    await page.keyboard.type("heizung");
    await expect(field).toHaveValue("heizung");
    await expect(field).toBeInViewport({ ratio: 1 });
  });

  test("ein anderer Ordner beginnt oben, mit seinem Kopf", async ({ page }) => {
    await login(page);
    await page
      .getByRole("link", { name: /jonas@/ })
      .first()
      .click();
    await page.getByRole("link", { name: /Alle Posteingänge/ }).click();
    await expect(page.getByRole("list", { name: "Alle Posteingänge" })).toBeVisible();
    await page.locator('a[data-tour="shared"]').click();
    await page
      .getByRole("link", { name: /^Posteingang/ })
      .first()
      .click();
    const list = page.getByRole("list", { name: "Posteingang", exact: true });
    await expect(list.getByRole("listitem").first()).toBeVisible();
    await scrollDown(page, list, 500);
    // Zurück im Verlauf: über die Ordnerliste zu „Alle Posteingänge“, ohne neu zu laden.
    await page.goBack();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Alle Posteingänge" })).toBeInViewport({
      ratio: 1,
    });
  });
});

test.describe("Kopf der Mail-Liste im dunklen Design @phone", () => {
  test.use({ colorScheme: "dark" });

  test("scrollt auch dunkel mit", async ({ page }) => {
    await headScrollsAway(page);
  });
});

test("am Desktop bleibt der Kopf der Mail-Liste stehen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  const list = await openInbox(page);
  const before = await scrollerOf(list).then((s) => s.evaluate((e) => e.scrollTop));
  const scroller = await scrollDown(page, list, 500);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(before);
  for (const part of mailHead(page)) await expect(part).toBeInViewport({ ratio: 1 });
});

/** Die Kontakte: ein niedriges Bild, damit die Liste des Seeds länger ist. */
const openContacts = async (page: Page, height: number) => {
  const width = page.viewportSize()!.width;
  await page.setViewportSize({ width, height });
  await login(page);
  await page.goto("/contacts");
  const row = page.getByRole("link", { name: /Petra Keller/ });
  await expect(row).toBeVisible();
  return row;
};

test.describe("Kopf der Kontakte am Handy @phone", () => {
  test("scrollt mit weg, die Auswahl-Leiste bleibt stehen", async ({ page }) => {
    const row = await openContacts(page, 480);
    const head = [
      page.getByRole("heading", { name: "Kontakte", exact: true }),
      page.getByRole("searchbox", { name: "Kontakte suchen" }),
    ];
    for (const part of head) await expect(part).toBeInViewport({ ratio: 1 });
    const scroller = await scrollDown(page, row, 300);
    for (const part of head) await expect(part).not.toBeInViewport();
    await scroller.evaluate((element) => element.scrollTo(0, 0));
    for (const part of head) await expect(part).toBeInViewport({ ratio: 1 });

    const before = (await row.boundingBox())!.y;
    await page.getByRole("button", { name: "Auswählen" }).click();
    await expect(page.getByText("0 ausgewählt")).toBeVisible();
    expect((await row.boundingBox())!.y).toBe(before);
    await scrollDown(page, row, 300);
    await expect(page.getByText("0 ausgewählt")).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Auswahl aufheben" }).click();
    await expect(page.getByText("0 ausgewählt")).toBeHidden();
  });
});

test("am Desktop bleibt der Kopf der Kontakte stehen", async ({ page }) => {
  const row = await openContacts(page, 480);
  const scroller = await scrollDown(page, row, 300);
  expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.getByRole("searchbox", { name: "Kontakte suchen" })).toBeInViewport({
    ratio: 1,
  });
});
