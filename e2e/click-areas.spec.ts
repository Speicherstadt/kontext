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
      const line = (await entry.boundingBox())!;
      await page.mouse.click(line.x + 20, line.y + line.height / 2);
      await expect(page).toHaveURL(/\/tasks\?task=/);
    } finally {
      await deleteTask(page, title);
    }
  });

  test("Einstellungen: Der Umschalter der Signatur reagiert bis an den Rand", async ({ page }) => {
    await loginAt(page, "/settings?section=signature");
    const modes = page.getByRole("group", { name: "Signatur bearbeiten als" }).first();
    await expect(modes).toBeVisible();
    expect(await deadPoints(modes)).toBe(0);
  });

  test("Firma: Die Zeile eines Postfachs öffnet auch neben ihren Knöpfen", async ({ page }) => {
    await loginAt(page, "/admin?section=mailboxes");
    const row = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: /^Regeln/ }) });
    await expect(row.first()).toBeVisible();
    expect(await deadPoints(row.first())).toBe(0);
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
