import { expect, type Locator, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { loginAt, personalAccountId, unique } from "./helpers";

/** DESIGN.md, „Keine toten Ränder“: Ein Bedienelement reagiert bis an seinen gezeichneten Rand. */

/** Wie viele Punkte im Raster von 2 px innerhalb von `box` zu keinem Link, Knopf oder Label gehören. */
const deadPoints = (box: Locator) =>
  box.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    // Die Ecken sind rund: 3 px vom Rand weg beginnen.
    const steps = (size: number) =>
      Array.from({ length: Math.floor((size - 6) / 2) + 1 }, (_, step) => 3 + step * 2);
    return steps(width)
      .flatMap((x) => steps(height).map((y) => document.elementFromPoint(left + x, top + y)))
      .filter((hit) => {
        const target = hit?.closest("a, button, label");
        return !target || !element.contains(target);
      }).length;
  });

/** Punkte auf der Mittellinie von `target`, auf denen etwas anderes darüber liegt. */
const coveredPoints = (target: Locator) =>
  target.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return Array.from({ length: Math.floor(width) - 1 }, (_, step) => step + 1).filter(
      (x) => !element.contains(document.elementFromPoint(left + x, top + height / 2)),
    );
  });

/** Fokus wie mit der Tastatur, damit der Ring erscheint. */
const tabTo = async (page: Page, target: Locator) => {
  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
};

const createTask = async (page: Page, title: string) => {
  const response = await page.request.post("/api/tasks", {
    data: { accountId: await personalAccountId("jonas"), title, dueDate: berlinDay() },
  });
  expect(response.ok()).toBe(true);
};

const deleteTask = async (page: Page, title: string) => {
  const { tasks } = (await (await page.request.get("/api/tasks")).json()) as {
    tasks: { id: string; title: string }[];
  };
  const task = tasks.find((one) => one.title === title);
  if (task) await page.request.delete(`/api/tasks/${task.id}`);
};

test.describe("Klickflächen", () => {
  // Mit `@phone` läuft ein Test nur am Handy, deshalb zweimal.
  for (const tag of ["", " @phone"])
    test(`Kalender: Die Auswahl der Ansicht reagiert bis an den Rand der Leiste${tag}`, async ({
      page,
    }) => {
      await loginAt(page, "/calendar?view=month");
      const views = page.getByRole("navigation", { name: "Ansicht" });
      expect(await deadPoints(views)).toBe(0);

      // 1 px unter der Oberkante der Leiste, über dem gezeichneten „Tag“.
      const bar = (await views.boundingBox())!;
      const day = (await views.getByRole("link", { name: "Tag" }).boundingBox())!;
      await page.mouse.click(day.x + day.width / 2, bar.y + 1);
      await expect(page).toHaveURL(/view=day/);
    });

  test("Aufgaben: Die Zeile öffnet bis an ihren Rand, in der Liste und im Kalender", async ({
    page,
  }) => {
    const title = unique("Klickfläche");
    await loginAt(page, "/tasks");
    await createTask(page, title);
    try {
      await page.reload();
      const link = page.getByRole("link", { name: new RegExp(title) });
      const row = page.locator("div.group", { has: link });
      expect(await deadPoints(row)).toBe(0);
      const box = (await row.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height - 2);
      await expect(page).toHaveURL(/task=/);

      const status = page.getByRole("group", { name: "Status" });
      expect(await deadPoints(status)).toBe(0);

      await page.goto("/calendar?view=agenda");
      const entry = page.getByRole("listitem").filter({ has: link }).last();
      await expect(entry).toBeVisible();
      expect(await deadPoints(entry)).toBe(0);
      // Den Fokusring trägt die Zeile, denn der Link darin zeigt keinen.
      await tabTo(page, link);
      await expect(entry).toHaveCSS("outline-style", "solid");
      await expect(entry).toHaveCSS("outline-width", "2px");
      const line = (await entry.boundingBox())!;
      await page.mouse.click(line.x + 20, line.y + line.height / 2);
      await expect(page).toHaveURL(/\/tasks\?task=/);
    } finally {
      await deleteTask(page, title);
    }
  });

  test("Aufgaben: Der Zeiger über dem Kasten der Suche ist der Textzeiger", async ({ page }) => {
    await loginAt(page, "/tasks");
    const box = page.locator("label", { has: page.getByPlaceholder("Aufgaben suchen") });
    await expect(box).toHaveCSS("cursor", "text");
  });

  test.describe("am Tablet", () => {
    test.use({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });

    test("Aufgaben: Ein Tipp rechts in der Zeile öffnet, kein unsichtbarer Papierkorb", async ({
      page,
    }) => {
      const title = unique("Tablet");
      await loginAt(page, "/tasks");
      await createTask(page, title);
      try {
        await page.reload();
        const link = page.getByRole("link", { name: new RegExp(title) });
        await expect(link).toBeVisible();
        const box = (await page.locator("div.group", { has: link }).boundingBox())!;
        await page.touchscreen.tap(box.x + box.width - 20, box.y + 20);
        await expect(page).toHaveURL(/task=/);
      } finally {
        await deleteTask(page, title);
      }
    });
  });

  test("Einstellungen: Der Umschalter der Signatur reagiert bis an den Rand", async ({ page }) => {
    await loginAt(page, "/settings?section=signature");
    const modes = page.getByRole("group", { name: "Signatur bearbeiten als" }).first();
    await expect(modes).toBeVisible();
    expect(await deadPoints(modes)).toBe(0);

    // Auch mit dem Fokus der Tastatur nimmt ein Teil dem Nachbarn nichts weg.
    const [editor, html] = ["Editor", "HTML"].map((name) => modes.getByRole("button", { name }));
    await tabTo(page, editor!);
    expect(await coveredPoints(html!)).toEqual([]);

    // Derselbe Baustein über der Vorschau, hell und dunkel.
    await html!.click();
    await page
      .getByRole("textbox", { name: /HTML-Quelltext/ })
      .first()
      .fill("<p>Weber</p>");
    const grounds = page.getByRole("group", { name: "Vorschau anzeigen in" }).first();
    expect(await deadPoints(grounds)).toBe(0);
    await grounds.getByRole("button", { name: "Dunkel" }).click();
    expect(await deadPoints(grounds)).toBe(0);
  });

  test("Firma: Die Zeile eines Postfachs öffnet neben ihren Knöpfen, die Knöpfe bleiben frei", async ({
    page,
  }) => {
    // „Gelöschte Elemente“ gibt es nur mit Enterprise (e2e/deleted-items.spec.ts).
    await page.route("**/api/company/edition", (route) =>
      route.fulfill({ json: { edition: "enterprise" } }),
    );
    await page.route("**/api/company/archive", (route) =>
      route.fulfill({
        json: { admin: true, retention: { known: true, ms: 86_400_000 }, accounts: [] },
      }),
    );
    await loginAt(page, "/admin?section=mailboxes");
    const row = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: /^Regeln für/ }) })
      .first();
    const deleted = row.getByRole("button", { name: /^Gelöschte Elemente von/ });
    await expect(deleted).toBeVisible();
    expect(await deadPoints(row)).toBe(0);
    for (const button of [deleted, row.getByRole("button", { name: /^Regeln für/ })])
      expect(await coveredPoints(button)).toEqual([]);
  });

  test("Termin: Ein Klick auf den Rand des Felds für Teilnehmer setzt den Cursor hinein", async ({
    page,
  }) => {
    await loginAt(page, "/calendar?event=new&start=2026-10-28T14:00");
    const field = page.getByRole("dialog").getByRole("combobox", { name: "Teilnehmer" });
    // `click` wartet, bis der Dialog steht; 4 px vom Rand liegt der Kasten, nicht das Feld darin.
    await field.locator("..").click({ position: { x: 4, y: 18 } });
    await expect(field).toBeFocused();
  });
});
