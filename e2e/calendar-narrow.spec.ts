import { expect, type Locator, type Page, test } from "@playwright/test";
import { jmapAs, login, loginAt, personalAccountId, unique } from "./helpers";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** Weit weg von den Terminen anderer Tests. */
const DAY = "2031-05-14";
/** In der Woche liegt nur die letzte Spalte unter dem Knopf. */
const SUNDAY = "2031-05-18";

/** Zwanzig Termine an einem Tag, der letzte endet kurz vor Mitternacht; räumen sich selbst weg. */
const fullDay = async (title: string, day = DAY) => {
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
        start: `${day}T${String(index + 4).padStart(2, "0")}:00:00`,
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

/** Was ein Test über die Oberfläche angelegt hat, wieder weg. */
const removeEvents = async (title: string) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: { id: string; title?: string }[] }>(
    "CalendarEvent/get",
    { accountId, properties: ["id", "title"] },
    CALENDARS,
  );
  const destroy = list.filter((event) => event.title === title).map(({ id }) => id);
  await client.call("CalendarEvent/set", { accountId, destroy }, CALENDARS);
};

const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

/** Ganz nach unten geschoben, liegt `last` frei über „Neuer Termin“. */
const staysFree = async (page: Page, last: Locator) => {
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

const lastIsFree = async (page: Page, view: string, title: string) => {
  await page.goto(`/calendar?view=${view}&date=${DAY}`);
  await staysFree(
    page,
    page.getByRole("main").getByRole("link", { name: new RegExp(`${title} 19`) }),
  );
};

/** Wie viele Pixel von `entry` nach dem Fokus unter „Neuer Termin“ liegen, in der Höhe. */
const hiddenByAdd = async (entry: Locator) => {
  await entry.focus();
  return entry.evaluate((element) => {
    const add = document.querySelector('main a[aria-label="Neuer Termin"]')!;
    const [a, b] = [element.getBoundingClientRect(), add.getBoundingClientRect()];
    const beside = a.right <= b.left || a.left >= b.right;
    return beside ? 0 : Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  });
};

/** Mit der Tastatur durch alle zwanzig Termine: Keiner liegt beim Fokus unter dem Knopf. */
const focusStaysFree = async (page: Page, views: string[], title: string, day: string) => {
  for (const view of views) {
    await page.goto(`/calendar?view=${view}&date=${day}`);
    const entries = page.getByRole("main").getByRole("link", { name: new RegExp(title) });
    await expect(entries).toHaveCount(20);
    for (const entry of await entries.all())
      expect(await hiddenByAdd(entry), `${view}: ${await entry.textContent()}`).toBe(0);
  }
};

/** Im Monat dasselbe für Termine, Tage und „+17 weitere“. */
const monthStaysFree = async (page: Page, size: { width: number; height: number }) => {
  await page.setViewportSize(size);
  await page.goto(`/calendar?view=month&date=${SUNDAY}`);
  const day = page.locator(`[data-month-day="${SUNDAY}"]`);
  // Am Handy stehen im Tag Punkte statt Links; beides kommt erst mit den Terminen.
  await expect(
    day
      .getByRole("link", { name: /weitere/ })
      .or(day.locator(".size-1\\.5"))
      .first(),
  ).toBeVisible();
  for (const link of await page.locator("[data-month-day]").getByRole("link").all())
    expect(await hiddenByAdd(link), `Monat: ${await link.textContent()}`).toBe(0);
};

test.describe("Kalender am Handy @phone", () => {
  test("ein fokussierter Termin liegt nicht unter „+“ @phone", async ({ page }) => {
    const title = unique("Fokus");
    const remove = await fullDay(title, SUNDAY);
    try {
      await login(page);
      await focusStaysFree(page, ["day", "agenda"], title, SUNDAY);
      await monthStaysFree(page, { width: 390, height: 560 });
    } finally {
      await remove();
    }
  });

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

  test("nach dem Speichern mit Enter bleibt kein Hinweis am „+“ stehen @phone", async ({
    page,
  }) => {
    const title = unique("Mit Enter");
    await loginAt(page, `/calendar?view=day&date=${DAY}`);
    const add = page.getByRole("link", { name: "Neuer Termin", exact: true });
    await add.tap();
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    await dialog.getByLabel("Titel").fill(title);
    await page.keyboard.press("Enter");
    try {
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("link", { name: title })).toBeVisible();
      // Der Dialog gibt den Fokus zurück; erst dann könnte der Hinweis aufgehen.
      await expect(add).toBeFocused();
      await page.waitForTimeout(1000);
      await expect(page.getByRole("tooltip")).toHaveCount(0);
    } finally {
      await removeEvents(title);
    }
  });

  test("Datum und Uhrzeit passen bei 320 px in den Dialog @phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await loginAt(page, `/calendar?date=${DAY}&event=new&start=${DAY}T09:00`);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Titel")).toBeVisible();
    const title = await boxOf(dialog.getByLabel("Titel"));
    const time = await boxOf(dialog.getByLabel(/^Beginn .*Uhrzeit/));
    expect(time.x + time.width).toBeLessThanOrEqual(title.x + title.width);
  });
});

test.describe("Kalender zwischen Handy und Seitenleiste", () => {
  test("„Neuer Termin“ ist bei jeder Breite genau einmal da und öffnet den Dialog", async ({
    page,
  }) => {
    await loginAt(page, `/calendar?view=week&date=${DAY}`);
    const add = page.getByRole("link", { name: "Neuer Termin", exact: true });
    // Die Grenzen von `md` (768 px) und `lg` (1024 px) und je eine Breite dazwischen.
    for (const width of [390, 767, 768, 900, 1023, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(add.filter({ visible: true }), `${width} px`).toHaveCount(1);
    }
    await page.setViewportSize({ width: 900, height: 900 });
    await add.filter({ visible: true }).hover();
    // Vorgelesen wird nur das Kürzel, den Namen trägt der Knopf selbst (tooltip.tsx).
    await expect(page.getByRole("tooltip")).toHaveText("C");
    await add.filter({ visible: true }).click();
    const dialog = page.getByRole("dialog", { name: "Neuer Termin" });
    await expect(dialog.getByLabel("Titel")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`event=new.*start=${DAY}T09`));
  });

  test("„+“ verdeckt bei 900 px in keiner Ansicht das Ende", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    const title = unique("Voller Tag");
    const remove = await fullDay(title);
    try {
      await login(page);
      await lastIsFree(page, "agenda", title);
      await lastIsFree(page, "day", title);
      await lastIsFree(page, "week", title);
      await page.goto(`/calendar?view=month&date=${DAY}`);
      const more = page.locator(`[data-month-day="${DAY}"]`).getByRole("link", { name: /weitere/ });
      // Erst mit den Terminen haben die Wochen ihre endgültige Höhe.
      await expect(more).toBeVisible();
      await staysFree(page, page.locator("[data-month-day]").last());
      // Auch in der Zeile selbst: Die nächste Woche liegt nicht über „+17 weitere“.
      await more.click({ trial: true });
      await page.getByRole("searchbox", { name: "Termine suchen" }).fill(title);
      const hits = page.getByRole("list", { name: "Gefundene Termine" }).getByRole("link");
      await expect(hits).toHaveCount(20);
      await staysFree(page, hits.last());
    } finally {
      await remove();
    }
  });

  test("ein fokussierter Termin liegt bei 900 px nicht unter „+“", async ({ page }) => {
    test.slow(); // Jeder Eintrag in fünf Ansichten bekommt einmal den Fokus.
    await page.setViewportSize({ width: 900, height: 700 });
    const title = unique("Fokus");
    const remove = await fullDay(title, SUNDAY);
    try {
      await login(page);
      await focusStaysFree(page, ["week", "day", "agenda"], title, SUNDAY);
      await page.getByRole("searchbox", { name: "Termine suchen" }).fill(title);
      const hits = page.getByRole("list", { name: "Gefundene Termine" }).getByRole("link");
      await expect(hits).toHaveCount(20);
      for (const hit of await hits.all()) expect(await hiddenByAdd(hit), "Suche").toBe(0);
      // In diesen Größen läge ein Tag oder „+17 weitere“ sonst unter dem Knopf.
      for (const size of [
        { width: 768, height: 700 },
        { width: 900, height: 500 },
      ])
        await monthStaysFree(page, size);
    } finally {
      await remove();
    }
  });

  test("im Monat überlappen sich die Wochen in einem niedrigen Fenster nicht", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await loginAt(page, `/calendar?view=month&date=${DAY}`);
    const days = page.locator("[data-month-day]");
    await expect(days).toHaveCount(42);
    const overlaps = await days.evaluateAll((cells) =>
      cells
        .slice(7)
        .map((cell, index) =>
          Math.round(
            cells[index]!.getBoundingClientRect().bottom - cell.getBoundingClientRect().top,
          ),
        ),
    );
    expect(Math.max(...overlaps)).toBeLessThanOrEqual(0);
  });

  test("„Neuer Termin“ bleibt am Tablet über der Tastatur", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await loginAt(page, `/calendar?view=week&date=${DAY}`);
    const add = page.getByRole("main").getByRole("link", { name: "Neuer Termin", exact: true });
    await expect(add).toBeVisible();
    // iPad: Die Tastatur verdeckt die Seite, ohne sie zu kürzen (use-visible-height.ts).
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", { value: 400, configurable: true });
      viewport.dispatchEvent(new Event("resize"));
    });
    await expect
      .poll(async () => {
        const box = await boxOf(add);
        return box.y + box.height;
      })
      .toBeLessThanOrEqual(400);
  });
});
