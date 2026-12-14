import { expect, test } from "@playwright/test";
import { addContacts, jonasCards, named, removeCards } from "./contacts-helpers";
import { login, longPressMenu } from "./helpers";

test.describe("Rechtsklick in den Kontakten", () => {
  test("auf einen Kontakt: Mail schreiben und Bearbeiten wie in seinem Fenster", async ({
    page,
  }) => {
    const id = Date.now().toString(36);
    const surname = `Einzeln${id}`;
    await addContacts([
      { ...named("Ida", surname), emails: { e: { address: `ida-${id}@einzeln.test` } } },
    ]);
    try {
      await login(page);
      await page.goto("/contacts");
      await page.getByRole("searchbox", { name: "Kontakte suchen" }).fill(surname);
      const line = page.getByRole("link", { name: new RegExp(`Ida ${surname}`) });
      const menu = page.getByRole("menu", { name: `Ida ${surname}` });

      await line.click({ button: "right" });
      await expect(menu.getByRole("menuitem", { name: "Löschen" })).toBeVisible();
      await menu.getByRole("menuitem", { name: "Bearbeiten" }).click();
      await expect(page.getByLabel("Nachname")).toHaveValue(surname);
      // Beim Bearbeiten haben die Zeilen kein Menü (keine Auswahl): erst zurück.
      await page.goBack();
      await expect(page.getByLabel("Nachname")).toHaveCount(0);

      await line.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Mail schreiben" }).click();
      await expect(
        page.getByRole("form", { name: "Neue Mail" }).getByText(`Ida ${surname}`),
      ).toBeVisible();
    } finally {
      await removeCards(id);
    }
  });

  test("auf einem ausgewählten: wirkt auf alle ausgewählten, daneben nur auf den einen", async ({
    page,
  }) => {
    const id = Date.now().toString(36);
    const surname = `Rechts${id}`;
    const group = `Verteiler ${id}`;
    await addContacts([
      named("Ada", surname),
      named("Bea", surname),
      named("Cem", surname),
      { kind: "group", name: { full: group }, members: {} },
    ]);
    try {
      await login(page);
      await page.goto("/contacts");
      await page.getByRole("searchbox", { name: "Kontakte suchen" }).fill(surname);
      await page.getByRole("checkbox", { name: `Ada ${surname} auswählen` }).click();
      await page.getByRole("checkbox", { name: `Bea ${surname} auswählen` }).click();
      await expect(page.getByText("2 ausgewählt")).toBeVisible();

      // Neben der Auswahl: nur Cem, die Auswahl bleibt.
      await page.getByRole("link", { name: new RegExp(`Cem ${surname}`) }).click({
        button: "right",
      });
      await page
        .getByRole("menu", { name: `Cem ${surname}` })
        .getByRole("menuitem", { name: "Löschen" })
        .click();
      // The question outlives the menu, which is gone once the item is chosen.
      await page
        .getByRole("alertdialog", { name: `Cem ${surname} wirklich löschen?` })
        .getByRole("button", { name: "Löschen", exact: true })
        .click();
      await expect(page.getByRole("link", { name: new RegExp(`Cem ${surname}`) })).toHaveCount(0);
      await expect(page.getByText("2 ausgewählt")).toBeVisible();

      // Auf einem ausgewählten: was die Auswahlleiste tut, für beide.
      const bea = page.getByRole("link", { name: new RegExp(`Bea ${surname}`) });
      const menu = page.getByRole("menu", { name: `Bea ${surname}` });
      await bea.click({ button: "right" });
      await expect(menu.getByRole("menuitem", { name: "Mail schreiben" })).toHaveCount(0);
      await menu.getByRole("menuitem", { name: "Zu Gruppe hinzufügen" }).click();
      await page
        .getByRole("menu", { name: "Zu Gruppe hinzufügen" })
        .getByRole("menuitem", { name: group })
        .click();
      // Die Meldung zu Cem kann noch stehen: die zur Gruppe suchen.
      await expect(
        page.getByRole("status").filter({ hasText: `2 zu „${group}“ hinzugefügt` }),
      ).toBeVisible();
      await expect
        .poll(async () => {
          const card = (await jonasCards()).cards.find((c) => c.name?.full === group);
          return Object.keys(card?.members ?? {}).length;
        })
        .toBe(2);

      await bea.click({ button: "right" });
      await menu.getByRole("menuitem", { name: "Löschen" }).click();
      await page
        .getByRole("alertdialog", { name: "2 Kontakte löschen?" })
        .getByRole("button", { name: "Löschen", exact: true })
        .click();
      await expect(
        page.getByRole("status").filter({ hasText: "2 Kontakte gelöscht" }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(surname) })).toHaveCount(0);
      await expect(page.getByText("ausgewählt")).toHaveCount(0);
    } finally {
      await removeCards(id);
    }
  });
});

test.describe("Kontakte am Handy @phone", () => {
  test("der lange Druck wählt aus, statt ein Menü zu öffnen @phone", async ({ page }) => {
    await login(page);
    await page.goto("/contacts");
    const row = page.getByRole("link", { name: /Markus Hoffmann/ });
    // Die Auswahl nimmt den Druck; das Menü des Systems kommt nicht.
    expect(await longPressMenu(row)).toBe(true);
    await expect(page.getByText("1 ausgewählt")).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
  });
});
