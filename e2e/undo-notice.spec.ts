import { expect, type Page, test } from "@playwright/test";
import { berlinDay } from "./berlin";
import { addMail, findMail, login, personalAccountId, unique } from "./helpers";

/**
 * „Rückgängig“ ohne Maus (#682): überall in der App, solange die Meldung es anbietet, auch nach dem
 * Wechsel in einen anderen Bereich. docs/accessibility-keyboard.md.
 */
const notice = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

const statusOf = (page: Page, title: string) =>
  page.evaluate(async (name) => {
    const { tasks } = await (await fetch("/api/tasks")).json();
    return (tasks as { title: string; status: string }[]).find((task) => task.title === name)
      ?.status;
  }, title);

/** Mit den Zifferntasten der Leiste, ohne die Maus zu bewegen. */
const goTo = async (page: Page, key: string, path: RegExp) => {
  await page.keyboard.press(key);
  await expect(page).toHaveURL(path);
};

test.describe("„Rückgängig“ mit der Tastatur", () => {
  test("eine im Kalender erledigte Aufgabe, auch noch von den Kontakten aus", async ({ page }) => {
    const title = unique("Abnahme Hoffmann");
    await login(page);
    const accountId = await personalAccountId("jonas");
    const created = await page.request.post("/api/tasks", {
      data: { accountId, title, dueDate: berlinDay() },
    });
    expect(created.status()).toBe(201);
    // Die Tasten hören erst zu, wenn die App steht.
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await goTo(page, "2", /\/calendar/);

    const ring = page.getByRole("button", { name: `„${title}“ erledigt` }).first();
    await ring.focus();
    await page.keyboard.press("Enter");
    await expect(notice(page, title)).toContainText("Strg+Z");
    await expect.poll(() => statusOf(page, title)).toBe("done");

    await goTo(page, "3", /\/contacts/);
    await page.keyboard.press("z");
    await expect(notice(page, title)).toHaveCount(0);
    await expect.poll(() => statusOf(page, title)).toBe("open");
  });

  test("eine verschobene Mail, mit Strg+Z, aber nicht aus einem Textfeld", async ({ page }) => {
    const subject = unique("Zurück aus dem Ordner");
    await addMail("jonas", "jonas", subject);
    const folder = async () => (await findMail("jonas", subject))?.folder;
    await login(page);
    await page.getByRole("checkbox", { name: `„${subject}“ auswählen` }).focus();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "Verschieben nach …" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Steuerberater" }).focus();
    await page.keyboard.press("Enter");
    await expect(notice(page, "Steuerberater")).toBeVisible();
    await expect.poll(folder).toBe("Steuerberater");

    await goTo(page, "4", /\/tasks/);
    const entry = page.getByRole("textbox", { name: "Neue Aufgabe" });
    await entry.focus();
    await page.keyboard.press("z");
    await page.keyboard.press("Control+z");
    await expect(notice(page, "Steuerberater")).toBeVisible();
    await entry.blur();
    await page.keyboard.press("Control+z");
    await expect(notice(page, "Steuerberater")).toHaveCount(0);
    await expect.poll(folder).toBe("inbox");
  });

  test("die Meldung bleibt, solange der Fokus auf „Rückgängig“ steht", async ({ page }) => {
    const subject = unique("Wartet auf mich");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await page.getByRole("checkbox", { name: `„${subject}“ auswählen` }).click();
    await page.clock.install();
    await page.getByRole("button", { name: "Archivieren" }).click();
    const undo = notice(page, "Archiviert").getByRole("button", { name: "Rückgängig" });
    await undo.focus();
    await expect(undo).toBeFocused();
    await page.clock.fastForward(11_000);
    // Liefe die Meldung ab, wäre sie nach dem nächsten Zeichnen weg.
    await page.waitForTimeout(500);
    await expect(undo).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("list", { name: "Posteingang" }).getByText(subject)).toBeVisible();
  });
});
