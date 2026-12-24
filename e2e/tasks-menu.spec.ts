import { expect, type Page, test } from "@playwright/test";
import { login, longPressMenu, unique } from "./helpers";

type ApiTask = { title: string; status: string; priority: string | null; dueDate: string | null };

/** The task as the server has it, asked from the signed-in page. */
const serverTask = async (page: Page, title: string) =>
  (
    (await page.evaluate(async () => (await (await fetch("/api/tasks")).json()).tasks)) as ApiTask[]
  ).find((task) => task.title === title);

const personalId = (page: Page) =>
  page.evaluate(
    async () =>
      (await (await fetch("/jmap/session")).json()).primaryAccounts[
        "urn:ietf:params:jmap:mail"
      ] as string,
  );

/** Typed into the quick entry of the list that is open. */
const addTask = async (page: Page, entry: string) => {
  await page.getByRole("textbox", { name: "Neue Aufgabe" }).fill(entry);
  await page.keyboard.press("Enter");
};

test.describe("Rechtsklick auf eine Aufgabe", () => {
  test("in der Liste: Priorität, Fälligkeit, abhaken und löschen, auch über die Tastatur", async ({
    page,
  }) => {
    const name = unique("Angebot Hoffmann");
    await login(page);
    await page.goto("/tasks");
    await addTask(page, `${name} morgen`);
    const row = page.getByRole("link", { name: new RegExp(name) });
    const menu = page.getByRole("menu", { name });

    await row.click({ button: "right" });
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Erledigt",
      "Status",
      "Priorität",
      "Fällig",
      "Löschen",
    ]);
    await menu.getByRole("menuitem", { name: "Priorität" }).click();
    await page
      .getByRole("menu", { name: "Priorität" })
      .getByRole("menuitemradio", { name: "Hoch" })
      .click();
    await expect(row.getByRole("img", { name: "Priorität: Hoch" })).toBeVisible();
    await expect.poll(async () => (await serverTask(page, name))?.priority).toBe("high");

    await row.click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Fällig" }).click();
    await page
      .getByRole("menu", { name: "Fällig" })
      .getByRole("menuitem", { name: "Heute" })
      .click();
    await expect(
      page.getByRole("list", { name: "Heute" }).getByRole("link", { name: new RegExp(name) }),
    ).toBeVisible();

    // Shift+F10 on the focused row: the first entry has the focus, Escape gives it back.
    await row.focus();
    await page.keyboard.press("Shift+F10");
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(row).toBeFocused();

    await row.click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Erledigt" }).click();
    await expect(page.getByRole("list", { name: "Erledigt" })).toContainText(name);
    await expect.poll(async () => (await serverTask(page, name))?.status).toBe("done");

    // Done, it offers to reopen; deleting asks first.
    await row.click({ button: "right" });
    await expect(menu.getByRole("menuitem").first()).toHaveText("Wieder öffnen");
    await menu.getByRole("menuitem", { name: "Löschen" }).click();
    await page
      .getByRole("alertdialog", { name: `„${name}“ löschen?` })
      .getByRole("button", { name: "Aufgabe löschen" })
      .click();
    await expect(page.getByRole("status").filter({ hasText: "Aufgabe gelöscht" })).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect.poll(() => serverTask(page, name)).toBeUndefined();
  });

  test("auf dem Board: eine Karte in eine andere Spalte, ohne sie zu ziehen", async ({ page }) => {
    const name = unique("Fliesen bestellen");
    await login(page);
    await page.goto(`/tasks?board=${await personalId(page)}&mode=board`);
    const open = page.getByRole("region", { name: "Offen" });
    await open.getByRole("button", { name: "Aufgabe in „Offen“" }).click();
    await open.getByRole("textbox", { name: "Aufgabe in „Offen“" }).fill(name);
    await page.keyboard.press("Enter");
    const card = page.getByRole("link", { name: new RegExp(name) });
    await expect(open.getByRole("link", { name: new RegExp(name) })).toBeVisible();

    await card.click({ button: "right" });
    await page.getByRole("menu", { name }).getByRole("menuitem", { name: "Status" }).click();
    const status = page.getByRole("menu", { name: "Status" });
    await expect(status.getByRole("menuitemradio", { name: "Offen" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await status.getByRole("menuitemradio", { name: "In Arbeit" }).click();
    await expect(
      page.getByRole("region", { name: "In Arbeit" }).getByRole("link", { name: new RegExp(name) }),
    ).toBeVisible();
    await expect.poll(async () => (await serverTask(page, name))?.status).toBe("doing");

    await card.click({ button: "right" });
    await page.getByRole("menu", { name }).getByRole("menuitem", { name: "Erledigt" }).click();
    await expect(
      page.getByRole("region", { name: "Erledigt" }).getByRole("link", { name: new RegExp(name) }),
    ).toBeVisible();

    // The notice offers to undo it, back to the column it came from.
    await page
      .getByRole("status")
      .filter({ hasText: `„${name}“ erledigt` })
      .getByRole("button", { name: "Rückgängig" })
      .click();
    await expect(
      page.getByRole("region", { name: "In Arbeit" }).getByRole("link", { name: new RegExp(name) }),
    ).toBeVisible();
    await expect.poll(async () => (await serverTask(page, name))?.status).toBe("doing");
  });

  test("im Kalender: derselbe Eintrag hakt die fällige Aufgabe ab", async ({ page }) => {
    const name = unique("Rückruf Bauamt");
    await login(page);
    await page.goto("/tasks?show=today");
    await addTask(page, name);
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();

    await page.getByRole("link", { name: "Kalender" }).first().click();
    await page.getByRole("link", { name: "Woche", exact: true }).click();
    const chip = page.getByRole("link", { name: new RegExp(name) }).first();
    await chip.click({ button: "right" });
    await page.getByRole("menu", { name }).getByRole("menuitem", { name: "Erledigt" }).click();
    await expect.poll(async () => (await serverTask(page, name))?.status).toBe("done");
    // Done, it leaves the calendar; „Rückgängig“ brings it back.
    await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
    await page
      .getByRole("status")
      .filter({ hasText: `„${name}“ erledigt` })
      .getByRole("button", { name: "Rückgängig" })
      .click();
    await expect(page.getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
    await expect.poll(async () => (await serverTask(page, name))?.status).toBe("open");
  });
});

test.describe("Aufgaben am Handy @phone", () => {
  test("der lange Druck öffnet kein eigenes Menü, das des Systems bleibt @phone", async ({
    page,
  }) => {
    const name = unique("Leiter abholen");
    await login(page, "max");
    await page.goto("/tasks");
    await addTask(page, name);
    const row = page.getByRole("link", { name: new RegExp(name) });
    await expect(row).toBeVisible();

    expect(await longPressMenu(row)).toBe(false);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(row).toBeVisible();
  });
});
