import { expect, type Page, test } from "@playwright/test";
import { setEncryptionAtRest } from "../src/jmap/encryption-at-rest";
import { jmapAs, login, rawInboxMail, unique } from "./helpers";
import { giveKey, PASSPHRASE, switchOnAtRest } from "./pgp-key";
import {
  deliverEncryptedRiskyMail,
  deliverRiskyMail,
  RISKY_EXE as EXE,
  HARMLESS_PDF as PDF,
} from "./risky-mail";

/**
 * Risky attachments of encrypted mails from outside (#456): decrypted in the browser, they carry
 * the same warning and ask first. Once encrypted by the sender, once by Stalwart at rest, which
 * every mail from outside then goes through.
 */

const openAndUnlock = async (page: Page, subject: string) => {
  await page.goto("/mail");
  await page.getByRole("list", { name: "Posteingang" }).getByText(subject).first().click();
  await page.getByLabel("Passphrase deines Schlüssels").fill(PASSPHRASE);
  await page.getByRole("button", { name: "Entsperren" }).click();
  return page.getByRole("list", { name: "Anhänge" });
};

const warnsAndAsks = async (page: Page, subject: string) => {
  const files = await openAndUnlock(page, subject);
  await expect(files.getByRole("listitem").filter({ hasText: EXE })).toContainText(
    "Riskant: Programm mit getarnter Endung",
  );
  await expect(files.getByRole("listitem").filter({ hasText: PDF })).not.toContainText("Riskant");

  // A button, not a link: a middle click or "Save link as" would skip the question.
  const risky = files.getByRole("button", { name: EXE });
  await expect(files.getByRole("link", { name: EXE })).toHaveCount(0);
  await expect(files.getByRole("link", { name: PDF })).toBeVisible();

  const saved: string[] = [];
  page.on("download", (download) => saved.push(download.suggestedFilename()));
  await risky.click();
  const dialog = page.getByRole("dialog", { name: "Riskanten Anhang herunterladen?" });
  await expect(dialog).toContainText(EXE);
  await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeFocused();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog).toBeHidden();

  await risky.click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Herunterladen" }).click();
  expect((await download).suggestedFilename()).toBe(EXE);
  // "Abbrechen" saved nothing: the only download is the one chosen.
  expect(saved).toEqual([EXE]);
};

const encryptedBySender = async (page: Page) => {
  await login(page, "sandra");
  const publicKey = await giveKey(page, "sandra");
  const subject = unique("Verschlüsselte Rechnung");
  await deliverEncryptedRiskyMail("sandra", subject, publicKey);
  await warnsAndAsks(page, subject);
};

const encryptedAtRest = async (page: Page) => {
  test.setTimeout(90_000);
  await login(page, "sandra");
  await giveKey(page, "sandra");
  await switchOnAtRest(page);
  const subject = unique("Rechnung, auf dem Server verschlüsselt");
  await deliverRiskyMail("sandra", subject);
  // Stalwart writes Authentication-Results on receipt and keeps it outside when it encrypts
  // (crates/crypto/src/mime/entity.rs, Unprotected); the files are only inside.
  await expect
    .poll(() => rawInboxMail("sandra", subject).catch(() => ""), { timeout: 30_000 })
    .toContain("multipart/encrypted");
  const raw = await rawInboxMail("sandra", subject);
  expect(raw.slice(0, raw.search(/\r?\n\r?\n/))).toMatch(/^Authentication-Results:/im);
  expect(raw).not.toContain(EXE);
  await warnsAndAsks(page, subject);
};

test.describe("Riskante Anhänge verschlüsselter Mails", () => {
  // Off again, whatever happened: other tests read Sandra's mails.
  test.afterEach(() => setEncryptionAtRest(jmapAs("sandra"), { "@type": "Disabled" }));

  test("warnt und fragt bei einer PGP-Mail von außen", async ({ page }) => encryptedBySender(page));
  test("warnt und fragt, wenn Stalwart die Mail verschlüsselt ablegt", async ({ page }) =>
    encryptedAtRest(page));
});

test.describe("Riskante Anhänge verschlüsselter Mails am Handy @phone", () => {
  test.afterEach(() => setEncryptionAtRest(jmapAs("sandra"), { "@type": "Disabled" }));

  test("warnt und fragt bei einer PGP-Mail von außen @phone", async ({ page }) =>
    encryptedBySender(page));
  test("warnt und fragt, wenn Stalwart die Mail verschlüsselt ablegt @phone", async ({ page }) =>
    encryptedAtRest(page));
});
