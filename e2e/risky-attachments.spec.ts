import { expect, type Page, test } from "@playwright/test";
import { address, jmapAs, login, mailboxAccountId, unique } from "./helpers";
import {
  deliverRiskyMail,
  RISKY_EXE as EXE,
  HARMLESS_PDF as PDF,
  RISKY_BODY,
  RISKY_CONTENT_TYPE,
} from "./risky-mail";

/**
 * Risky attachments (src/lib/risky-attachment.ts): a program disguised as a PDF, once from
 * outside over SMTP (Stalwart writes Authentication-Results on top), once from a colleague (no
 * such header), which gets neither the warning nor the question.
 */

/** The same mail from Anna, put into Jonas' inbox as it is: no Authentication-Results. */
const importFromColleague = async (subject: string) => {
  const client = jmapAs("jonas");
  const accountId = await mailboxAccountId("jonas", "jonas");
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const inbox = list.find((box) => box.role === "inbox")!.id;
  const raw = [
    `From: Anna <${address("anna")}>`,
    `To: <${address("jonas")}>`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${Date.now()}@weber-haustechnik.test>`,
    "MIME-Version: 1.0",
    `Content-Type: ${RISKY_CONTENT_TYPE}`,
    "",
    RISKY_BODY,
  ].join("\r\n");
  const { blobId } = await client.upload(accountId, raw, "message/rfc822");
  await client.call("Email/import", {
    accountId,
    emails: { r: { blobId, mailboxIds: { [inbox]: true }, receivedAt: new Date().toISOString() } },
  });
};

const openMail = async (page: Page, subject: string) => {
  await login(page, "jonas");
  await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
  return page.getByRole("list", { name: "Anhänge" });
};

const warnsAndAsks = async (page: Page) => {
  const subject = unique("Rechnung von außen");
  await deliverRiskyMail("jonas", subject);
  const cards = await openMail(page, subject);
  await expect(cards.getByRole("listitem").filter({ hasText: EXE })).toContainText(
    "Riskant: Programm mit getarnter Endung",
  );
  await expect(cards.getByRole("listitem").filter({ hasText: PDF })).not.toContainText("Riskant");

  // Asks, "Abbrechen" first; cancelling downloads nothing.
  await cards.getByRole("button", { name: `${EXE} herunterladen` }).click();
  const dialog = page.getByRole("dialog", { name: "Riskanten Anhang herunterladen?" });
  await expect(dialog).toContainText(EXE);
  await expect(dialog.getByRole("button", { name: "Abbrechen" })).toBeFocused();
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog).toBeHidden();

  await cards.getByRole("button", { name: `${EXE} herunterladen` }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Herunterladen" }).click();
  expect((await download).suggestedFilename()).toBe(EXE);

  // A harmless file downloads straight away; "Alle herunterladen" asks once for all.
  const pdf = page.waitForEvent("download");
  await cards.getByRole("button", { name: `${PDF} herunterladen` }).click();
  expect((await pdf).suggestedFilename()).toBe(PDF);
  await page.getByRole("button", { name: "Alle herunterladen" }).click();
  await expect(dialog).toContainText("Programm mit getarnter Endung");
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog).toBeHidden();
};

const colleagueNotAsked = async (page: Page) => {
  const subject = unique("Rechnung von Anna");
  await importFromColleague(subject);
  const cards = await openMail(page, subject);
  await expect(cards).toContainText(EXE);
  const download = page.waitForEvent("download");
  await cards.getByRole("button", { name: `${EXE} herunterladen` }).click();
  expect((await download).suggestedFilename()).toBe(EXE);
  await expect(cards).not.toContainText("Riskant");
  await expect(page.getByRole("dialog")).toHaveCount(0);
};

test.describe("Riskante Anhänge", () => {
  test("warnt und fragt bei einer Mail von außen", async ({ page }) => warnsAndAsks(page));
  test("fragt nicht bei einer Mail von Kollegen", async ({ page }) => colleagueNotAsked(page));
});

test.describe("Riskante Anhänge am Handy @phone", () => {
  test("warnt und fragt bei einer Mail von außen @phone", async ({ page }) => warnsAndAsks(page));
  test("fragt nicht bei einer Mail von Kollegen @phone", async ({ page }) =>
    colleagueNotAsked(page));
});
