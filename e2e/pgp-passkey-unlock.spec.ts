import { expect, type Page, test } from "@playwright/test";
import { login, unique } from "./helpers";
import {
  addPasskey,
  removePasskeys,
  signInWithPasskey,
  withAuthenticator,
} from "./passkey-helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";
import { deliverEncryptedRiskyMail, HARMLESS_PDF } from "./risky-mail";

/**
 * Den eigenen PGP-Schlüssel mit einem Passkey entsperren (#590): Chromes virtueller Authenticator
 * kann PRF (hmac-secret), wie ein Plattform-Passkey oder Sicherheitsschlüssel.
 */

const ownCard = (page: Page) => page.getByRole("region", { name: "Mein Schlüssel" });
const SET_UP = "Mit Passkey entsperren einrichten";

/** Richtet „Mit Passkey entsperren“ ein: erst die Passphrase, dann der Passkey. */
const setUpPasskeyUnlock = async (page: Page) => {
  await page.goto("/settings?section=encryption");
  await ownCard(page).getByRole("button", { name: SET_UP }).click();
  const dialog = page.getByRole("dialog", { name: SET_UP });
  await dialog.getByLabel("Passphrase deines Schlüssels").fill(PASSPHRASE);
  await dialog.getByRole("button", { name: "Weiter" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Dein Passkey entsperrt jetzt deinen Schlüssel." }),
  ).toBeVisible();
  await expect(
    ownCard(page)
      .getByRole("list", { name: "Passkeys, die deinen Schlüssel entsperren" })
      .getByRole("listitem"),
  ).toHaveCount(1);
};

/** Eine Mail, die der Absender für den Schlüssel verschlüsselt hat; offen in der Ansicht. */
const openEncryptedMail = async (page: Page, publicKey: string) => {
  const subject = unique("Rechnung per Passkey");
  await deliverEncryptedRiskyMail("anna", subject, publicKey);
  await page.goto("/mail");
  await page.getByRole("list", { name: "Posteingang" }).getByText(subject).first().click();
  await expect(page.getByRole("article").getByText("Verschlüsselt", { exact: true })).toBeVisible();
};

const attachments = (page: Page) => page.getByRole("list", { name: "Anhänge" });

/**
 * Ohne den Schlüssel und die Passkeys des Tests: Ein gleichnamiger Passkey aus dem vorigen Test
 * stünde sonst schon in der Liste.
 */
const cleanUp = async (page: Page) => {
  await page.request.delete("/api/pgp/me");
  await removePasskeys("anna");
};

test.describe("Verschlüsselung: mit Passkey entsperren", () => {
  test("einrichten, neu laden, mit dem Passkey eine verschlüsselte Mail lesen – ohne Passphrase", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await withAuthenticator(page, { prf: true });
    try {
      await login(page, "anna");
      const publicKey = await giveKey(page, "anna");
      await addPasskey(page, "Werkbank");
      await setUpPasskeyUnlock(page);

      // Nach dem Neuladen ist der Schlüssel gesperrt („Bis zum Neuladen“ ist der Standard).
      await page.reload();
      await expect(ownCard(page)).toContainText("Dein Schlüssel ist gesperrt.");

      await openEncryptedMail(page, publicKey);
      const passphrase = page.getByLabel("Passphrase deines Schlüssels");
      await expect(passphrase).toBeVisible();
      await page.getByRole("button", { name: "Mit Passkey entsperren" }).click();
      await expect(attachments(page).getByText(HARMLESS_PDF)).toBeVisible();
      await expect(passphrase).toBeHidden();
    } finally {
      await cleanUp(page);
    }
  });

  test("nach der Anmeldung mit dem Passkey ist der Schlüssel offen, ohne weiteren Dialog", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await withAuthenticator(page, { prf: true });
    try {
      await login(page, "anna");
      const publicKey = await giveKey(page, "anna");
      await addPasskey(page, "Werkbank");
      await setUpPasskeyUnlock(page);

      const subject = unique("Rechnung nach Anmeldung");
      await deliverEncryptedRiskyMail("anna", subject, publicKey);
      await signInWithPasskey(page);
      // Ohne Neuladen: Das Geheimnis der Anmeldung liegt nur im Speicher des Tabs.
      await page.getByRole("list", { name: "Posteingang" }).getByText(subject).first().click();
      await expect(attachments(page).getByText(HARMLESS_PDF)).toBeVisible();
      await expect(page.getByLabel("Passphrase deines Schlüssels")).toHaveCount(0);
    } finally {
      await cleanUp(page);
    }
  });
});
