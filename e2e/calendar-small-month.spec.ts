import { expect, type Page, test } from "@playwright/test";
import { listCalendars } from "../src/jmap/calendar";
import { createEvent, deleteEvent } from "../src/jmap/calendar-write";
import { jmapAs, login, personalAccountId, unique } from "./helpers";

/**
 * Der kleine Monat in der Seitenleiste: gefüllt der gewählte Tag, blau getönt die gezeigten Tage,
 * heute blau auf getönter Fläche (DESIGN.md, „Tage im Kalender“). Heute ist immer Mittwoch, der
 * 28. Oktober 2026; der November beginnt im Blatt mit Montag, dem 26. Oktober.
 */
const TODAY = "2026-10-28";
const CLEAR = "rgba(0, 0, 0, 0)";
const WHITE = "rgb(255, 255, 255)";
const PRIMARY = "rgb(24, 24, 27)";
const ON_PRIMARY = "rgb(250, 250, 250)";
const INK = "rgb(30, 64, 175)";
/** `bg-accent/24`, hell und dunkel. */
const TINT =
  /^(rgba\(37, 99, 235, 0\.24\)|color\(srgb 0\.145\d* 0\.388\d* 0\.921\d* \/ 0\.24\)|oklab\(.* \/ 0\.24\))$/;
const BLUE = "rgb(37, 99, 235)";

const mini = (page: Page, day: string) => page.locator(`[data-mini-day="${day}"]`);

const open = async (page: Page, search: string) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00+01:00`));
  await page.goto(`/calendar${search}`);
};

/** Die getönten Tage im Blatt. */
const shown = (page: Page) =>
  page
    .locator("[data-shown] [data-mini-day]")
    .evaluateAll((days) => days.map((day) => day.getAttribute("data-mini-day")));

test.describe("Kleiner Monat", () => {
  test.beforeEach(({ page }) => login(page));

  for (const { scheme, fill, text, ink } of [
    { scheme: "light", fill: PRIMARY, text: ON_PRIMARY, ink: INK },
    {
      scheme: "dark",
      fill: ON_PRIMARY,
      text: "rgb(9, 9, 11)",
      ink: "rgb(96, 165, 250)",
    },
  ] as const)
    test(`füllt den gewählten Tag, heute ist nur getönt (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, "?view=day&date=2026-11-10");
      await expect(mini(page, "2026-11-10")).toHaveCSS("background-color", fill);
      await expect(mini(page, "2026-11-10")).toHaveCSS("color", text);
      await expect(mini(page, "2026-11-11")).toHaveCSS("background-color", CLEAR);
      // Auch als Tag eines anderen Monats, der sonst gedämpft ist.
      await expect(mini(page, TODAY)).toHaveCSS("background-color", TINT);
      await expect(mini(page, TODAY)).toHaveCSS("color", ink);
    });

  for (const scheme of ["light", "dark"] as const)
    test(`füllt heute blau, wenn es gewählt ist (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, `?date=${TODAY}`);
      await expect(mini(page, TODAY)).toHaveCSS("background-color", BLUE);
      await expect(mini(page, TODAY)).toHaveCSS("color", WHITE);
    });

  test("tönt genau die Tage, die die Ansicht zeigt", async ({ page }) => {
    const november = (from: number, to: number) =>
      Array.from(
        { length: to - from + 1 },
        (_, i) => `2026-11-${String(from + i).padStart(2, "0")}`,
      );
    await open(page, "?view=week&date=2026-11-11");
    await expect.poll(() => shown(page)).toEqual(november(9, 15));
    await page.getByRole("link", { name: "Arbeitswoche", exact: true }).click();
    await expect.poll(() => shown(page)).toEqual(november(9, 13));
    await page.getByRole("link", { name: "Tag", exact: true }).click();
    await expect.poll(() => shown(page)).toEqual(["2026-11-11"]);
    await page.getByRole("link", { name: "Monat", exact: true }).click();
    await expect.poll(() => shown(page)).toEqual([]);
    // 30 Tage ab dem 11. November reichen bis zum 10. Dezember, das Blatt bis zum 6.
    await page.getByRole("link", { name: "Liste", exact: true }).click();
    await expect
      .poll(() => shown(page))
      .toEqual([...november(11, 30), ...[1, 2, 3, 4, 5, 6].map((day) => `2026-12-0${day}`)]);
  });

  test("sagt Screenreadern, welcher Tag gewählt und welcher heute ist", async ({ page }) => {
    await open(page, "?date=2026-10-27");
    await expect(mini(page, "2026-10-27")).toHaveAccessibleDescription("Ausgewählt");
    await expect(mini(page, TODAY)).toHaveAccessibleDescription("Heute");
    await expect(mini(page, "2026-10-29")).toHaveAccessibleDescription("");
    // Den gewählten Tag nennt der Router „page“ und überschreibt damit `date`.
    await mini(page, TODAY).click();
    await expect(mini(page, TODAY)).toHaveAccessibleDescription("Heute Ausgewählt");
  });

  test("behält den Fokus, wenn der gewählte Tag in einem anderen Monat liegt", async ({ page }) => {
    await open(page, "?date=2026-10-14");
    await mini(page, "2026-10-14").focus();
    await page.keyboard.press("PageDown");
    await expect(mini(page, "2026-11-01")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/date=2026-11-01/);
    await expect(mini(page, "2026-11-01")).toHaveAttribute("data-on", "true");
    await expect(mini(page, "2026-11-01")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(mini(page, "2026-11-02")).toBeFocused();
    // Ein Tag des Nachbarmonats im selben Blatt: Das Blatt wechselt, der Fokus bleibt.
    await mini(page, "2026-12-03").click();
    await expect(page.getByText("Dezember 2026", { exact: true }).first()).toBeVisible();
    await expect(mini(page, "2026-12-03")).toBeFocused();
  });

  test("blättert mit einem Tag desselben Monats zu ihm zurück", async ({ page }) => {
    await open(page, "?date=2026-10-14");
    await page.getByRole("button", { name: "Nächster Monat" }).click();
    await page.getByRole("button", { name: "Nächster Monat" }).click();
    await expect(mini(page, TODAY)).toHaveCount(0);
    await page.getByRole("link", { name: "Heute", exact: true }).click();
    await expect(mini(page, TODAY)).toBeVisible();
  });

  for (const date of ["", "?date=2026-09-15"])
    test(`„Heute“ blättert zu heute zurück, mit Klick und Taste T (/calendar${date})`, async ({
      page,
    }) => {
      const next = page.getByRole("button", { name: "Nächster Monat" });
      const away = async () => {
        await next.click();
        await next.click();
        await next.click();
        await expect(mini(page, TODAY)).toHaveCount(0);
      };
      await open(page, date);
      await away();
      await page.getByRole("link", { name: "Heute", exact: true }).click();
      await expect(mini(page, TODAY)).toBeVisible();
      // Heute ist jetzt gewählt, am gewählten Tag ändert die Taste also nichts.
      await away();
      await page.locator('[data-mini-day][tabindex="0"]').focus();
      await page.keyboard.press("t");
      await expect(mini(page, TODAY)).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(mini(page, "2026-10-29")).toBeFocused();
    });

  test("behält den Fokus, wenn die Taste T auch den gewählten Tag wechselt", async ({ page }) => {
    await open(page, "?date=2026-07-15");
    await mini(page, "2026-07-15").focus();
    await page.keyboard.press("t");
    await expect(mini(page, TODAY)).toHaveAttribute("data-on", "true");
    await expect(mini(page, TODAY)).toBeFocused();
  });

  test("nimmt den Fokus mit der Taste T auch von einem Tag im selben Blatt mit", async ({
    page,
  }) => {
    await open(page, "");
    await mini(page, TODAY).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(mini(page, "2026-10-27")).toBeFocused();
    await page.keyboard.press("t");
    await expect(mini(page, TODAY)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(mini(page, "2026-10-29")).toBeFocused();
  });

  test("holt mit der Taste T den Fokus nicht zurück, wenn man daneben geklickt hat", async ({
    page,
  }) => {
    await open(page, "");
    await mini(page, TODAY).focus();
    await page.locator("aside").getByText("Oktober 2026", { exact: true }).click();
    await expect(mini(page, TODAY)).not.toBeFocused();
    await page.keyboard.press("t");
    await expect(page.locator("[data-mini-day]:focus")).toHaveCount(0);
  });

  test("bleibt stehen, wenn „Heute“ mit Strg in einem neuen Tab aufgeht", async ({ page }) => {
    await open(page, "?date=2026-07-15");
    await expect(mini(page, "2026-07-15")).toBeVisible();
    const tab = page.context().waitForEvent("page");
    await page
      .getByRole("link", { name: "Heute", exact: true })
      .click({ modifiers: ["ControlOrMeta"] });
    await tab;
    await expect(page).toHaveURL(/date=2026-07-15/);
    await expect(mini(page, "2026-07-15")).toBeVisible();
  });

  test("bleibt beim geblätterten Monat, wenn man einen Termin öffnet", async ({ page }) => {
    const client = jmapAs("jonas");
    const accountId = await personalAccountId("jonas");
    const [calendar] = await listCalendars(client, accountId);
    const title = unique("Kleiner Monat");
    const id = await createEvent(client, accountId, calendar!.id, {
      title,
      start: "2026-10-29T10:00:00",
      timeZone: "Europe/Berlin",
      duration: "PT1H",
    });
    try {
      await open(page, "");
      await page.getByRole("button", { name: "Nächster Monat" }).click();
      await page.getByRole("button", { name: "Nächster Monat" }).click();
      await page.locator('[data-day="2026-10-29"]').getByText(title).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(mini(page, TODAY)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(mini(page, TODAY)).toHaveCount(0);
    } finally {
      await deleteEvent(client, accountId, id);
    }
  });

  test("hebt auch auf dem Band den Tag unter der Maus hervor", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await open(page, "?view=week&date=2026-10-14");
    await mini(page, "2026-10-15").hover();
    // Das Grau sonst wäre dunkel so hell wie das Band (1,0:1).
    await expect(mini(page, "2026-10-15")).toHaveCSS("background-color", "rgb(9, 9, 11)");
  });

  test("lässt heute unter der Maus blau, nur kräftiger", async ({ page }) => {
    await open(page, "?view=week&date=2026-10-27");
    const color = () => mini(page, TODAY).evaluate((day) => getComputedStyle(day).backgroundColor);
    await expect.poll(color).toMatch(TINT);
    await mini(page, TODAY).hover();
    await expect.poll(color).toMatch(/0\.3\)$/);
  });

  test("lässt die Seitenleiste in einem niedrigen Fenster scrollen", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 480 });
    await open(page, "?date=2026-10-14");
    const last = page.locator("aside:has([data-mini-day])").getByRole("checkbox").last();
    await expect(last).toBeAttached();
    await expect(last).not.toBeInViewport();
    await mini(page, "2026-10-14").hover();
    await page.mouse.wheel(0, 2_000);
    await expect(last).toBeInViewport();
  });

  test("hebt den Tag unter der Maus hervor, nicht den gefüllten", async ({ page }) => {
    await open(page, "?view=day&date=2026-10-14");
    await mini(page, "2026-10-20").hover();
    await expect(mini(page, "2026-10-20")).not.toHaveCSS("background-color", CLEAR);
    await mini(page, "2026-10-14").hover();
    await expect(mini(page, "2026-10-14")).toHaveCSS("background-color", PRIMARY);
  });
});

test.describe("Kleiner Monat am Tablet", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

  test("macht die Tage 44 px hoch", async ({ page }) => {
    await login(page);
    await open(page, "?date=2026-10-14");
    const box = await mini(page, "2026-10-14").boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe("Gewählter Tag und heute in der Ansicht", () => {
  test.beforeEach(({ page }) => login(page));

  /** Der Kreis um die Zahl eines Tages, über der Woche und im Monat. */
  const circle = (page: Page, day: string) =>
    page.locator(
      `[data-day-header="${day}"] > span:last-child, [data-month-day="${day}"] > a:first-child`,
    );

  for (const view of ["week", "workweek", "month"])
    test(`füllt den gewählten Tag, heute ist nur getönt (${view})`, async ({ page }) => {
      await open(page, `?view=${view}&date=2026-10-27`);
      await expect(circle(page, "2026-10-27")).toHaveCSS("background-color", PRIMARY);
      await expect(circle(page, "2026-10-27")).toHaveCSS("color", ON_PRIMARY);
      await expect(circle(page, TODAY)).toHaveCSS("background-color", TINT);
      await expect(circle(page, TODAY)).toHaveCSS("color", INK);
      await expect(circle(page, "2026-10-29")).toHaveCSS("background-color", CLEAR);
      await mini(page, TODAY).click();
      await expect(circle(page, TODAY)).toHaveCSS("background-color", BLUE);
      await expect(circle(page, TODAY)).toHaveCSS("color", WHITE);
      await expect(circle(page, "2026-10-27")).toHaveCSS("background-color", CLEAR);
    });

  test("wählt den Tag, an dem man einen Termin anlegt", async ({ page }) => {
    await open(page, "?view=week&date=2026-10-27");
    const hour = (day: string, time: string) =>
      page.getByRole("link", { name: `Neuer Termin, ${day}. Oktober, ${time}`, exact: true });
    const close = async () => {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };
    // Mit einem Klick auf eine freie Stunde …
    await hour("Donnerstag, 29", "13:00").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await close();
    await expect(circle(page, "2026-10-29")).toHaveCSS("background-color", PRIMARY);
    await expect(mini(page, "2026-10-29")).toHaveAttribute("data-on", "true");
    // … und mit einem aufgezogenen Zeitraum.
    const from = (await hour("Freitag, 30", "13:00").boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 90, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByRole("dialog")).toBeVisible();
    await close();
    await expect(circle(page, "2026-10-30")).toHaveCSS("background-color", PRIMARY);
  });

  test("füllt den einzigen Tag der Tagesansicht nicht", async ({ page }) => {
    await open(page, "?view=day&date=2026-10-27");
    await expect(circle(page, "2026-10-27")).toHaveCSS("background-color", CLEAR);
  });

  test("nennt im Monat die Tage beim Namen und heute als heute", async ({ page }) => {
    await open(page, "?view=month&date=2026-10-14");
    const today = page.locator(`[data-month-day="${TODAY}"]`);
    await expect(
      today.getByRole("link", { name: "Mittwoch, 28. Oktober 2026", exact: true }),
    ).toHaveAttribute("aria-current", "date");
    await expect(page.locator('[data-month-day] > [aria-current="date"]')).toHaveCount(1);
  });

  test("nennt in der Woche den Tag heute", async ({ page }) => {
    await open(page, "?view=week&date=2026-10-27");
    await expect(page.locator(`[data-day-header="${TODAY}"]`)).toHaveAttribute(
      "aria-current",
      "date",
    );
    await expect(page.locator('[data-day-header][aria-current="date"]')).toHaveCount(1);
  });

  test("nennt in der Liste den Tag heute", async ({ page }) => {
    const client = jmapAs("jonas");
    const accountId = await personalAccountId("jonas");
    const [calendar] = await listCalendars(client, accountId);
    // Die Liste zeigt nur Tage, an denen etwas steht.
    const ids = await Promise.all(
      [TODAY, "2026-10-29"].map((day) =>
        createEvent(client, accountId, calendar!.id, {
          title: unique("Liste"),
          start: `${day}T10:00:00`,
          timeZone: "Europe/Berlin",
          duration: "PT1H",
        }),
      ),
    );
    try {
      await open(page, "?view=agenda&date=2026-10-27");
      const heading = (name: string) => page.getByRole("heading", { name, exact: true });
      await expect(heading("Mittwoch, 28. Oktober")).toHaveAttribute("aria-current", "date");
      await expect(heading("Donnerstag, 29. Oktober")).not.toHaveAttribute("aria-current");
    } finally {
      for (const id of ids) await deleteEvent(client, accountId, id);
    }
  });

  test("füllt am Handy im Monat den gewählten Tag und tönt heute @phone", async ({ page }) => {
    await open(page, "?view=month&date=2026-10-27");
    await expect(circle(page, "2026-10-27")).toHaveCSS("background-color", PRIMARY);
    await expect(circle(page, TODAY)).toHaveCSS("background-color", TINT);
    await expect(circle(page, TODAY)).toHaveCSS("color", INK);
    await expect(circle(page, "2026-10-29")).toHaveCSS("background-color", CLEAR);
  });

  test("nennt am Handy in der Wochenleiste den gewählten Tag und heute @phone", async ({
    page,
  }) => {
    await open(page, "?date=2026-10-27");
    const week = page.getByRole("navigation", { name: "Woche", exact: true });
    await expect(week.getByRole("link", { name: /27/ })).toHaveAccessibleDescription("Ausgewählt");
    await expect(week.getByRole("link", { name: /28/ })).toHaveAccessibleDescription("Heute");
  });
});
