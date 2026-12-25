import { expect, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { jmapAs, login, personalAccountId, unique } from "./helpers";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];
const PLACE = "Rheinstraße 12, Bühl";

/** Heute in Jonas' Kalender: ein ganztägiger Termin und je einer pro Länge, alle mit Ort. */
const appointmentsToday = async (minutes: number[]) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: { id: string; isDefault: boolean }[] }>(
    "Calendar/get",
    { accountId },
    CALENDARS,
  );
  const calendar = list.find((c) => c.isDefault) ?? list[0]!;
  const name = unique("Zeilen");
  const common = {
    calendarIds: { [calendar.id]: true },
    locations: { l1: { "@type": "Location", name: PLACE } },
  };
  const timed = minutes.map((length, index) => ({
    ...common,
    title: `${name} – ${length} Minuten`,
    // Früh am Tag, wo die Testdaten nichts haben, sonst stünde der Termin in halber Breite.
    start: `${berlinDay()}T0${index * 2}:00:00`,
    duration: `PT${length}M`,
    timeZone: "Europe/Berlin",
  }));
  const allDay = {
    ...common,
    title: `${name} Tag`,
    start: `${berlinDay()}T00:00:00`,
    showWithoutTime: true,
    duration: "P1D",
  };
  const { created } = await client.call<{ created: Record<string, { id: string }> }>(
    "CalendarEvent/set",
    { accountId, create: Object.fromEntries([...timed, allDay].map((e, i) => [`e${i}`, e])) },
    CALENDARS,
  );
  const ids = Object.values(created).map(({ id }) => id);
  return {
    name,
    remove: () => client.call("CalendarEvent/set", { accountId, destroy: ids }, CALENDARS),
  };
};

/** Die Zeilen eines Termins im Raster: wie viel von jeder innerhalb des Rahmens steht (0 bis 1). */
const shownLines = (page: Page, title: string) =>
  page
    .locator("[data-day] a:not([data-new-slot])")
    .filter({ hasText: title })
    .evaluate((block) => {
      const frame = block.getBoundingClientRect();
      return Array.from(block.children).map((line) => {
        const { top, bottom, left } = line.getBoundingClientRect();
        if (left >= frame.right) return 0;
        const inside = Math.min(bottom, frame.bottom) - Math.max(top, frame.top);
        // Eine zusammengedrückte Zeile kappt sich selbst: Es zählt die Höhe ihres Texts.
        return Number((Math.max(0, inside) / line.scrollHeight).toFixed(1));
      });
    });

const wholeLines = async (page: Page, view: "week" | "day") => {
  const { name, remove } = await appointmentsToday([90, 60, 45, 30]);
  try {
    await login(page);
    await page.goto(`/calendar?view=${view}&date=${berlinDay()}`);
    await expect(page.getByText(`${name} – 90 Minuten`)).toBeVisible();
    // Titel, Zeit, Ort: was nicht ganz passt, fehlt ganz.
    expect.soft(await shownLines(page, `${name} – 90 Minuten`)).toEqual([1, 1, 1]);
    expect.soft(await shownLines(page, `${name} – 60 Minuten`)).toEqual([1, 1, 1]);
    expect.soft(await shownLines(page, `${name} – 45 Minuten`)).toEqual([1, 1, 0]);
    expect.soft(await shownLines(page, `${name} – 30 Minuten`)).toEqual([1, 0, 0]);

    // „ganztägig“ steht vollständig in seiner Spalte.
    const label = page.getByText(/^ganz\u00ad?tägig$/);
    await expect(label).toBeVisible();
    const { text, box } = await label.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { left, right } = range.getBoundingClientRect();
      const { width, x } = element.getBoundingClientRect();
      return { text: { left, right }, box: { left: x, right: x + width } };
    });
    expect(text.left).toBeGreaterThanOrEqual(box.left);
    expect(text.right).toBeLessThanOrEqual(box.right);
  } finally {
    await remove();
  }
};

test("Kalender zeigt in der Woche nur ganze Zeilen", async ({ page }) => {
  await wholeLines(page, "week");
});

test("Kalender zeigt am Tag nur ganze Zeilen @phone", async ({ page }) => {
  await wholeLines(page, "day");
});
