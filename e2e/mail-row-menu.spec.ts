import { expect, type Page, test } from "@playwright/test";
import { addMail, findMail, login, longPress, unique } from "./helpers";

/** The line of a mail in the list. */
const line = (page: Page, subject: string) =>
  page.getByRole("list", { name: "Posteingang" }).getByRole("link", { name: new RegExp(subject) });

const box = (page: Page, subject: string) =>
  page.getByRole("checkbox", { name: `„${subject}“ auswählen` });

test.describe("Rechtsklick auf eine Mail", () => {
  test("antwortet und archiviert, ohne die Mail vorher zu öffnen", async ({ page }) => {
    const subject = unique("Rechtsklick Angebot");
    await addMail("jonas", "jonas", subject);
    await login(page);

    await line(page, subject).click({ button: "right" });
    const menu = page.getByRole("menu", { name: subject });
    await menu.getByRole("menuitem", { name: "Antworten", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(`Re: ${subject}`);

    await line(page, subject).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Archivieren" }).click();
    await expect(line(page, subject)).toHaveCount(0);
    await expect.poll(async () => (await findMail("jonas", subject))?.folder).toBe("archive");
  });

  test("setzt eine Kategorie über das Untermenü", async ({ page }) => {
    const subject = unique("Rechtsklick Kategorie");
    await addMail("jonas", "jonas", subject);
    await login(page);

    await line(page, subject).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Kategorie" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Erledigt" }).click();
    await expect
      .poll(async () => (await findMail("jonas", subject))?.keywords)
      .toContain("erledigt");
  });

  test("gilt auf einer ausgewählten Mail für die ganze Auswahl", async ({ page }) => {
    const subjects = [unique("Rechtsklick Auswahl 1"), unique("Rechtsklick Auswahl 2")];
    const other = unique("Rechtsklick nicht ausgewählt");
    for (const subject of [other, ...subjects]) await addMail("jonas", "jonas", subject);
    await login(page);
    for (const subject of subjects) await box(page, subject).click();

    await line(page, subjects[0]!).click({ button: "right" });
    // Several mails: nothing to answer.
    await expect(page.getByRole("menuitem", { name: "Antworten", exact: true })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Löschen" }).click();
    await expect(page.getByText(/ausgewählt$/)).toHaveCount(0);
    for (const subject of subjects)
      await expect.poll(async () => (await findMail("jonas", subject))?.folder).toBe("trash");
    expect((await findMail("jonas", other))?.folder).toBe("inbox");
  });

  test("legt die Mail über das Untermenü auf Wiedervorlage", async ({ page }) => {
    const subject = unique("Rechtsklick Wiedervorlage");
    await addMail("jonas", "jonas", subject);
    await login(page);

    await line(page, subject).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Wiedervorlage" }).click();
    await page.getByRole("menuitem", { name: /^Morgen 08:00/ }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^Kommt .* 08:00 wieder/ }),
    ).toBeVisible();
    await expect(line(page, subject)).toHaveCount(0);
  });

  test("Umschalt+Rechtsklick lässt das Menü des Browsers", async ({ page }) => {
    const subject = unique("Rechtsklick Umschalt");
    await addMail("jonas", "jonas", subject);
    await login(page);
    await line(page, subject).click({ button: "right", modifiers: ["Shift"] });
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
});

test.describe("Antworten aus der Auswahl am Handy @phone", () => {
  test("eine ausgewählte Mail: „…“ bietet Antworten @phone", async ({ page }) => {
    const subject = unique("Handy Antwort");
    await addMail("max", "max", subject);
    await login(page, "max");
    await longPress(page.getByRole("link", { name: new RegExp(subject) }));
    await expect(page.getByText("1 ausgewählt")).toBeVisible();

    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await page.getByRole("menuitem", { name: "Antworten", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(`Re: ${subject}`);
    await expect(page.getByText(/ausgewählt$/)).toHaveCount(0);
  });
});
