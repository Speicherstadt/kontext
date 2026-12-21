import { expect, test } from "@playwright/test";
import { login } from "./helpers";
import { addPasskey, passkeys, signInWithPasskey, withAuthenticator } from "./passkey-helpers";

test.describe("Passkeys", () => {
  test("legt einen Passkey an, meldet sich damit an, benennt ihn um und löscht ihn", async ({
    page,
  }) => {
    await withAuthenticator(page);
    await login(page, "max");
    await addPasskey(page, "Werkstatt-PC");

    await signInWithPasskey(page);

    await page.goto("/settings?section=security");
    const row = passkeys(page).getByRole("listitem").filter({ hasText: "Werkstatt-PC" });
    await row.getByRole("button", { name: "Umbenennen" }).click();
    await passkeys(page).getByLabel("Name").fill("Büro-PC");
    await passkeys(page).getByRole("button", { name: "Speichern" }).click();
    const renamed = passkeys(page).getByRole("listitem").filter({ hasText: "Büro-PC" });
    await expect(renamed).toBeVisible();

    await renamed.getByRole("button", { name: "Löschen" }).click();
    await page.getByRole("button", { name: "Ja, weiter" }).click();

    // Stalwart 1.2.2 widerruft beim Löschen eines Passkeys alle Sitzungen; der Passkey geht nicht mehr.
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole("button", { name: "Mit Passkey anmelden" }).click();
    await expect(page.getByRole("alert")).toContainText("Dieser Passkey ist hier nicht bekannt");

    await login(page, "max");
    await page.goto("/settings?section=security");
    await expect(page.getByText("Noch keine Passkeys.")).toBeVisible();
  });

  test("lehnt einen neuen Passkey mit falschem Passwort ab", async ({ page }) => {
    await withAuthenticator(page);
    await login(page, "sandra");
    await page.goto("/settings?section=security");
    await page.getByRole("button", { name: "Passkey hinzufügen" }).click();
    await page.getByLabel("Name").fill("Fremd");
    await page.getByLabel("Passwort").last().fill("falsch");
    await page.getByRole("button", { name: "Passkey anlegen" }).click();
    await expect(page.getByRole("alert")).toHaveText("Das aktuelle Passwort stimmt nicht.");
  });
});

test.describe("Passkeys am Handy @phone", () => {
  test("legt einen Passkey an und meldet sich damit an @phone", async ({ page }) => {
    await withAuthenticator(page);
    await login(page, "anna");
    await addPasskey(page, "Handy");
    await signInWithPasskey(page);
  });
});
