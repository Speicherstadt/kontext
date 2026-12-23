import { expect, test } from "@playwright/test";
import { jmapAs, login, longPress, personalAccountId, unique } from "./helpers";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** A new calendar of Jonas's; its id, to look at it and to clean up. */
const newCalendar = async (name: string) => {
  const accountId = await personalAccountId("jonas");
  const { created } = await jmapAs("jonas").call<{ created: Record<string, { id: string }> }>(
    "Calendar/set",
    { accountId, create: { c: { name } } },
    USING,
  );
  return { accountId, id: created.c!.id };
};

const calendarOf = async (accountId: string, id: string) => {
  const { list } = await jmapAs("jonas").call<{ list: { name: string; isVisible?: boolean }[] }>(
    "Calendar/get",
    { accountId, ids: [id], properties: ["name", "isVisible"] },
    USING,
  );
  return list[0];
};

const remove = (accountId: string, id: string) =>
  jmapAs("jonas").call("Calendar/set", { accountId, destroy: [id] }, USING);

test.describe("Rechtsklick auf einen Kalender in der Seitenleiste", () => {
  test("blendet aus, benennt um und löscht, wie „Kalender verwalten“", async ({ page }) => {
    const name = unique("Rechtsklick");
    const { accountId, id } = await newCalendar(name);
    try {
      await login(page);
      await page.goto("/calendar");
      const row = page.getByText(name, { exact: true });
      const menu = page.getByRole("menu", { name: `Kalendermenü „${name}“` });

      await row.click({ button: "right" });
      await expect(menu.getByRole("menuitem")).toHaveText([
        "Name und Farbe",
        "Teilen",
        "Erinnerung",
        "Als .ics exportieren",
        "Kalender löschen",
      ]);
      // Anzeigen ist ein Häkchen: Das Menü bleibt offen, die Box daneben folgt.
      await menu.getByRole("menuitemcheckbox", { name: "Anzeigen" }).click();
      await expect(menu.getByRole("menuitemcheckbox", { name: "Anzeigen" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      await expect(page.getByLabel(`${name} anzeigen`)).not.toBeChecked();
      await expect.poll(async () => (await calendarOf(accountId, id))?.isVisible).toBe(false);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);

      const renamed = `${name} neu`;
      await row.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Name und Farbe" }).click();
      const dialog = page.getByRole("dialog", { name: `„${name}“ bearbeiten` });
      await dialog.getByLabel("Name des Kalenders").fill(renamed);
      await dialog.getByRole("button", { name: "Speichern" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByText(renamed, { exact: true })).toBeVisible();
      await expect.poll(async () => (await calendarOf(accountId, id))?.name).toBe(renamed);

      await page.getByText(renamed, { exact: true }).click({ button: "right" });
      await page
        .getByRole("menu", { name: `Kalendermenü „${renamed}“` })
        .getByRole("menuitem", { name: "Kalender löschen" })
        .click();
      await page
        .getByRole("alertdialog", { name: `Kalender „${renamed}“ mit allen Terminen löschen?` })
        .getByRole("button", { name: "Kalender löschen" })
        .click();
      await expect(page.getByText(renamed, { exact: true })).toHaveCount(0);
      await expect.poll(() => calendarOf(accountId, id)).toBeUndefined();
    } finally {
      await remove(accountId, id).catch(() => undefined);
    }
  });

  test("nach „Name und Farbe“ und Escape steht der Fokus auf der Box", async ({ page }) => {
    const name = unique("Fokus");
    const { accountId, id } = await newCalendar(name);
    try {
      await login(page);
      await page.goto("/calendar");
      const box = page.getByLabel(`${name} anzeigen`);

      await page.getByText(name, { exact: true }).click({ button: "right" });
      await page
        .getByRole("menu", { name: `Kalendermenü „${name}“` })
        .getByRole("menuitem", { name: "Name und Farbe" })
        .click();
      const dialog = page.getByRole("dialog", { name: `„${name}“ bearbeiten` });
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");

      await expect(dialog).toHaveCount(0);
      await expect(box).toBeFocused();
      await expect(box).toBeChecked(); // der Fokus schaltet sie nicht um
    } finally {
      await remove(accountId, id).catch(() => undefined);
    }
  });

  test("öffnet mit Shift+F10 auf der Box und lässt den Standardkalender stehen", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/calendar");
    // Der Standardkalender (wie in calendar.spec.ts „Kalender verwalten“).
    const box = page.getByLabel("Mein Kalender anzeigen");
    await box.focus();
    await page.keyboard.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Kalendermenü „Mein Kalender“" });
    await expect(menu.getByRole("menuitemcheckbox", { name: "Anzeigen" })).toBeFocused();
    await expect(menu.getByRole("menuitem", { name: "Kalender löschen" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(box).toBeFocused();
  });

  test("lässt nach Escape die Kürzel des Kalenders und der App-Leiste gelten", async ({ page }) => {
    await login(page);
    await page.goto("/calendar");
    await page.getByText("Mein Kalender", { exact: true }).click({ button: "right" });
    await expect(page.getByRole("menu", { name: "Kalendermenü „Mein Kalender“" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Mein Kalender anzeigen")).toBeFocused();

    await page.keyboard.press("d");
    await expect(page).toHaveURL(/view=day/);
    await expect(page.getByLabel("Mein Kalender anzeigen")).toBeFocused();
    await page.keyboard.press("1");
    await expect(page).not.toHaveURL(/\/calendar/);
  });

  test("auf „Geburtstage“: nur Anzeigen", async ({ page }) => {
    await login(page);
    await page.goto("/calendar");
    await page.getByText("Geburtstage", { exact: true }).click({ button: "right" });
    const menu = page.getByRole("menu", { name: "Kalendermenü „Geburtstage“" });
    await expect(menu.getByRole("menuitemcheckbox")).toHaveText(["Anzeigen"]);
    await expect(menu.getByRole("menuitem")).toHaveCount(0);
  });

  test("am Handy: ein langer Druck in „Kalender verwalten“ öffnet kein eigenes Menü @phone", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/calendar");
    await page.getByRole("button", { name: "Kalender verwalten" }).click();
    const manage = page.getByRole("dialog", { name: "Kalender verwalten" });
    await longPress(manage.getByText("Geburtstage", { exact: true }));
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(manage).toBeVisible();
  });
});
