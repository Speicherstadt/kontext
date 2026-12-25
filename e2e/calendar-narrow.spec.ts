import { expect, type Locator, type Page, test } from "@playwright/test";
import { jmapAs, login, personalAccountId, unique } from "./helpers";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** Weit weg von den Terminen anderer Tests. */
const DAY = "2031-05-14";

/** Zwanzig Termine an einem Tag, der letzte endet kurz vor Mitternacht; räumen sich selbst weg. */
const fullDay = async (title: string) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: { id: string; isDefault: boolean }[] }>(
    "Calendar/get",
    { accountId },
    CALENDARS,
  );
  const calendar = list.find((c) => c.isDefault) ?? list[0]!;
  const create = Object.fromEntries(
    Array.from({ length: 20 }, (_, index) => [
      `e${index}`,
      {
        calendarIds: { [calendar.id]: true },
        title: `${title} ${index}`,
        start: `${DAY}T${String(index + 4).padStart(2, "0")}:00:00`,
        timeZone: "Europe/Berlin",
        duration: "PT55M",
      },
    ]),
  );
  const { created } = await client.call<{ created: Record<string, { id: string }> }>(
    "CalendarEvent/set",
    { accountId, create },
    CALENDARS,
  );
  const ids = Object.values(created).map(({ id }) => id);
  return () => client.call("CalendarEvent/set", { accountId, destroy: ids }, CALENDARS);
};

const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

/** Ganz nach unten geschoben, liegt der letzte Eintrag frei über „Neuer Termin“. */
const lastIsFree = async (page: Page, view: string, title: string) => {
  await page.goto(`/calendar?view=${view}&date=${DAY}`);
  const last = page.getByRole("main").getByRole("link", { name: new RegExp(`${title} 19`) });
  await expect(last).toBeAttached();
  await last.evaluate((element) => {
    const above = (node: Element | null): Element[] =>
      node ? [node, ...above(node.parentElement)] : [];
    const scroller = above(element).find((node) => node.scrollHeight > node.clientHeight + 1);
    scroller?.scrollTo({ top: scroller.scrollHeight });
  });
  const add = await boxOf(
    page.getByRole("main").getByRole("link", { name: "Neuer Termin", exact: true }),
  );
  await expect
    .poll(async () => {
      const entry = await boxOf(last);
      return entry.y + entry.height;
    })
    .toBeLessThanOrEqual(add.y);
};

test.describe("Kalender am Handy @phone", () => {
  test("„+“ verdeckt den letzten Termin nicht @phone", async ({ page }) => {
    const title = unique("Voller Tag");
    const remove = await fullDay(title);
    try {
      await login(page);
      await lastIsFree(page, "agenda", title);
      await lastIsFree(page, "day", title);
    } finally {
      await remove();
    }
  });

  test("Datum und Uhrzeit passen bei 320 px in den Dialog @phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await login(page);
    await page.goto(`/calendar?date=${DAY}&event=new&start=${DAY}T09:00`);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Titel")).toBeVisible();
    const title = await boxOf(dialog.getByLabel("Titel"));
    const time = await boxOf(dialog.getByLabel(/^Beginn .*Uhrzeit/));
    expect(time.x + time.width).toBeLessThanOrEqual(title.x + title.width);
  });
});
