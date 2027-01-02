import { expect, test } from "@playwright/test";
import { type Access, rightsFor } from "../src/lib/sharing";
import { address, jmapAs, loginAt, longPress, personalAccountId, unique } from "./helpers";

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** A new calendar of Jonas's, shared as told; its id, to look at it and to clean up. */
const newCalendar = async (name: string, access: Record<string, Exclude<Access, "none">> = {}) => {
  const accountId = await personalAccountId("jonas");
  const shares = Object.entries(access).map(async ([user, level]) => [
    await personalAccountId(user),
    rightsFor(level, "calendar"),
  ]);
  const shareWith = Object.fromEntries(await Promise.all(shares));
  const { created } = await jmapAs("jonas").call<{ created: Record<string, { id: string }> }>(
    "Calendar/set",
    { accountId, create: { c: { name, color: "#2563eb", shareWith } } },
    USING,
  );
  return { accountId, id: created.c!.id };
};

type Seen = { name: string; color: string; isVisible?: boolean };

/** The calendar as `user` sees it. */
const calendarOf = async (accountId: string, id: string, user = "jonas") => {
  const { list } = await jmapAs(user).call<{ list: Seen[] }>(
    "Calendar/get",
    { accountId, ids: [id], properties: ["name", "color", "isVisible"] },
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
      await loginAt(page, "/calendar");
      const row = page.getByText(name, { exact: true });
      const menu = page.getByRole("menu", { name: `Kalendermenü „${name}“` });

      await row.click({ button: "right" });
      await expect(menu.getByRole("menuitem")).toHaveText([
        "Name und Farbe",
        "Teilen",
        "Link für Externe",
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
      await loginAt(page, "/calendar");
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
    await loginAt(page, "/calendar");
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
    await loginAt(page, "/calendar");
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

  for (const { row, entry, path } of [
    { row: "Fällige Aufgaben", entry: "Aufgaben öffnen", path: /\/tasks/ },
    { row: "Geburtstage", entry: "Kontakte öffnen", path: /\/contacts/ },
  ]) {
    test(`auf „${row}“: Anzeigen und „${entry}“`, async ({ page }) => {
      await loginAt(page, "/calendar");
      await page.getByText(row, { exact: true }).click({ button: "right" });
      const menu = page.getByRole("menu", { name: `Kalendermenü „${row}“` });
      await expect(menu.getByRole("menuitemcheckbox")).toHaveText(["Anzeigen"]);
      await expect(menu.getByRole("menuitem")).toHaveText([entry]);
      await menu.getByRole("menuitem", { name: entry }).click();
      await expect(page).toHaveURL(path);
    });
  }

  // Anna darf den Kalender nur lesen, Max darf ihn bearbeiten, Sandra hat nichts geändert.
  for (const [user, access] of [
    ["anna", "read"],
    ["max", "edit"],
  ] as const) {
    test(`Name und Farbe am geteilten Kalender (${access}) sieht nur ${user}`, async ({ page }) => {
      const name = unique("Geteilt");
      const { accountId, id } = await newCalendar(name, { [user]: access, sandra: "read" });
      try {
        await loginAt(page, "/calendar", user);
        await page.getByText(name, { exact: true }).click({ button: "right" });
        await page
          .getByRole("menu", { name: `Kalendermenü „${name}“` })
          .getByRole("menuitem", { name: "Name und Farbe" })
          .click();
        const dialog = page.getByRole("dialog", { name: `„${name}“ bearbeiten` });
        const own = `${name} für mich`;
        await dialog.getByLabel("Name des Kalenders").fill(own);
        await dialog.getByRole("button", { name: "Violett" }).click();
        await dialog.getByRole("button", { name: "Speichern" }).click();
        await expect(dialog).toHaveCount(0);

        await expect(page.getByText(own, { exact: true })).toBeVisible();
        expect(await calendarOf(accountId, id, user)).toMatchObject({
          name: own,
          color: "#9333ea",
        });
        for (const other of ["jonas", "sandra"])
          expect(await calendarOf(accountId, id, other)).toMatchObject({ name, color: "#2563eb" });
      } finally {
        await remove(accountId, id).catch(() => undefined);
      }
    });
  }

  // Mitglieder gelten als Besitzer; ihre Änderung sähen auch andere Mitglieder (calendar-actions.tsx).
  test("am Kalender eines gemeinsamen Postfachs fehlt „Name und Farbe“", async ({ page }) => {
    await loginAt(page, "/calendar", "anna");
    await page.getByLabel(`${address("info")} anzeigen`).click({ button: "right" });
    const menu = page.getByRole("menu", { name: `Kalendermenü „${address("info")}“` });
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Link für Externe",
      "Erinnerung",
      "Als .ics exportieren",
    ]);
  });

  test("am Handy: Name und Farbe eines geteilten Kalenders in „Kalender verwalten“ @phone", async ({
    page,
  }) => {
    const name = unique("Unterwegs");
    const { accountId, id } = await newCalendar(name, { anna: "read" });
    try {
      await loginAt(page, "/calendar", "anna");
      await page.getByRole("button", { name: "Kalender verwalten" }).click();
      await page.getByRole("button", { name: `Name und Farbe: ${name}` }).click();
      const dialog = page.getByRole("dialog", { name: `„${name}“ bearbeiten` });
      await dialog.getByRole("button", { name: "Violett" }).click();
      await dialog.getByRole("button", { name: "Speichern" }).click();
      await expect(dialog).toHaveCount(0);
      expect(await calendarOf(accountId, id, "anna")).toMatchObject({ name, color: "#9333ea" });
      expect(await calendarOf(accountId, id)).toMatchObject({ name, color: "#2563eb" });
    } finally {
      await remove(accountId, id).catch(() => undefined);
    }
  });

  test("am Handy: ein langer Druck in „Kalender verwalten“ öffnet kein eigenes Menü @phone", async ({
    page,
  }) => {
    await loginAt(page, "/calendar");
    await page.getByRole("button", { name: "Kalender verwalten" }).click();
    const manage = page.getByRole("dialog", { name: "Kalender verwalten" });
    await longPress(manage.getByText("Geburtstage", { exact: true }));
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(manage).toBeVisible();
  });
});
