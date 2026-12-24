/**
 * Die Signatur folgt dem Absender (#663): Im gemeinsamen Postfach gilt die eigene für dessen
 * Adresse, beim Wechsel unter „Von“ tauscht Kontext sie aus, auch im wieder geöffneten Entwurf.
 * Von Hand geändert bleibt sie stehen, bis man zustimmt.
 */
import { expect, type Page, test } from "@playwright/test";
import { updateIdentity } from "../src/jmap/settings";
import type { Identity } from "../src/jmap/types";
import { markedSignature } from "../src/lib/signature-html";
import {
  addMail,
  address,
  discardWritten,
  inboxMails,
  jmapAs,
  login,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";
import { openMailbox } from "./sidebar";

const OWN = "Jonas Weber, Geschäftsführer";
const TEAM = "Ihr Team von Weber Haustechnik";

/** Setzt je eigener Adresse die Signatur in den Einstellungen; das Gruppenkonto bleibt ohne. */
const sign = async (signatures: Record<string, string>) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: Identity[] }>("Identity/get", { accountId }, [
    "urn:ietf:params:jmap:core",
    "urn:ietf:params:jmap:submission",
  ]);
  for (const { id, email } of list) {
    const text = signatures[email] ?? "";
    const htmlSignature = text && `<p><strong>${text}</strong><br>Etwaige Anhänge vertraulich</p>`;
    await updateIdentity(client, accountId, id, { htmlSignature, textSignature: text });
  }
};

const bodyOf = (page: Page) => page.getByRole("textbox", { name: "Ihre Nachricht …" });
const from = (page: Page) => page.getByLabel("Von", { exact: true });

/** Der Name einer Option nennt nur den Absendernamen, die Adresse steht in ihrem Text. */
const sendAs = async (page: Page, user: string) => {
  await from(page).click();
  await page
    .getByRole("option")
    .filter({ hasText: `${user}@` })
    .first()
    .click();
};

const write = async (page: Page, subject: string) => {
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await page.getByRole("combobox", { name: "An", exact: true }).fill(address("anna"));
  await page.keyboard.press("Enter");
  await page.getByLabel("Betreff").fill(subject);
  await expect(bodyOf(page)).toContainText(OWN);
  await bodyOf(page).locator("p").first().click();
  await page.keyboard.type("Wann passt es Ihnen?");
};

test.beforeEach(async () => {
  await sign({ [address("jonas")]: OWN, [address("info")]: TEAM });
});
test.afterEach(async () => {
  await sign({});
});

test("aus dem gemeinsamen Postfach: neue Mail, Antwort und Weiterleitung", async ({ page }) => {
  const subject = unique("Heizung tropft");
  await addMail("jonas", "info", subject);
  try {
    await login(page);
    await openMailbox(page, "info");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await expect(from(page)).toContainText("info@");
    await expect(bodyOf(page)).toContainText(TEAM);
    await page.getByRole("button", { name: "Verwerfen" }).click();

    for (const answer of [/^Antworten/, /^Weiterleiten/]) {
      await openMailbox(page, "info");
      await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
      await page.getByRole("link", { name: answer }).first().click();
      await expect(bodyOf(page)).toContainText("Eine Mail nur für diesen Test.");
      // Über dem Zitat.
      await expect(bodyOf(page)).toHaveText(new RegExp(`${TEAM}.*Eine Mail nur`, "s"));
      await page.getByRole("button", { name: "Verwerfen" }).click();
      await expect(bodyOf(page)).toHaveCount(0);
    }
  } finally {
    await removeMails("jonas", "info", [subject]);
  }
});

test("wechselt mit dem Absender, auch im Entwurf, und kommt so an", async ({ page }) => {
  const subject = unique("Termin Wartung");
  try {
    await login(page);
    await write(page, subject);
    await sendAs(page, "info");
    await expect(bodyOf(page)).toContainText(TEAM);
    await expect(bodyOf(page)).not.toContainText(OWN);
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Entwurf gespeichert" })).toBeVisible();

    await openMailbox(page, "info");
    await page
      .getByRole("navigation", { name: /^info@/ })
      .getByRole("link", { name: /Entwürfe/ })
      .click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect(bodyOf(page).getByText(TEAM)).toHaveCount(1);
    await expect(from(page)).toContainText("info@");
    // Die Signatur nennt „Anhänge“; „Anhang vergessen?“ darf danach nicht fragen.
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    await expect
      .poll(async () => (await inboxMails("anna")).some((mail) => mail.subject === subject))
      .toBe(true);
  } finally {
    await removeMails("jonas", "info", [subject]);
    await removeMails("jonas", "jonas", [subject]);
    await removeMails("anna", "anna", [subject]);
  }
});

test("im eigenen Entwurf wechselt sie, ohne doppelt zu erscheinen", async ({ page }) => {
  const subject = unique("Angebot Bad");
  try {
    await login(page);
    await write(page, subject);
    await page.getByRole("button", { name: "Als Entwurf speichern" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Entwurf gespeichert" })).toBeVisible();
    await page
      .getByRole("link", { name: /Entwürfe/ })
      .first()
      .click();
    await page.getByRole("list", { name: "Entwürfe" }).getByText(subject).click();
    await expect(bodyOf(page).getByText(OWN)).toHaveCount(1);
    await sendAs(page, "info");
    await expect(bodyOf(page).getByText(TEAM)).toHaveCount(1);
    await expect(bodyOf(page).getByText(OWN)).toHaveCount(0);
    await expect(bodyOf(page)).toContainText("Wann passt es Ihnen?");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await sendAs(page, "jonas");
    await expect(bodyOf(page).getByText(OWN)).toHaveCount(1);
    await expect(bodyOf(page).getByText(TEAM)).toHaveCount(0);
    await discardWritten(page);
  } finally {
    await removeMails("jonas", "jonas", [subject]);
    await removeMails("jonas", "info", [subject]);
  }
});

test("von Hand geändert bleibt sie bis zur Zustimmung stehen @phone", async ({ page }) => {
  const subject = unique("Rückfrage");
  try {
    await login(page);
    await write(page, subject);
    await bodyOf(page).getByText(OWN).click();
    await page.keyboard.press("End");
    await page.keyboard.type(", mobil 4711");
    await sendAs(page, "info");
    const question = page.getByRole("alertdialog", { name: "Geänderte Signatur ersetzen?" });
    await expect(question).toContainText(address("info"));
    await question.getByRole("button", { name: "Abbrechen" }).click();
    await expect(bodyOf(page)).toContainText("mobil 4711");
    await expect(from(page)).toContainText("info@");
    await expect(from(page)).toBeFocused();

    // Zurück zum ersten Absender: Es ist seine, also keine Frage.
    await sendAs(page, "jonas");
    await expect(question).toHaveCount(0);
    await sendAs(page, "info");
    await question.getByRole("button", { name: "Ersetzen" }).click();
    await expect(bodyOf(page)).toContainText(TEAM);
    await expect(bodyOf(page)).not.toContainText("mobil 4711");
    await expect(bodyOf(page)).toContainText("Wann passt es Ihnen?");
    await discardWritten(page);
  } finally {
    await removeMails("jonas", "jonas", [subject]);
    await removeMails("jonas", "info", [subject]);
  }
});

test("mit den Tasten entfernt kommt sie nicht zurück", async ({ page }) => {
  await login(page);
  await write(page, unique("Ohne Signatur"));
  // Unter dem eigenen Text bis zum Ende markieren und löschen.
  await page.keyboard.press("ControlOrMeta+Shift+End");
  await page.keyboard.press("Delete");
  await expect(bodyOf(page)).toHaveText("Wann passt es Ihnen?");
  await sendAs(page, "info");
  await expect(from(page)).toContainText("info@");
  await expect(bodyOf(page)).toHaveText("Wann passt es Ihnen?");
  await discardWritten(page);
});

test("„Rückgängig“ nach „Signatur entfernen“ setzt die des gewählten Absenders ein", async ({
  page,
}) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{ list: Identity[] }>("Identity/get", { accountId }, [
    "urn:ietf:params:jmap:core",
    "urn:ietf:params:jmap:submission",
  ]);
  const { id } = list.find(({ email }) => email === address("jonas"))!;
  await updateIdentity(client, accountId, id, { htmlSignature: markedSignature(`<p>${OWN}</p>`) });

  await login(page);
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await bodyOf(page).getByRole("button", { name: "Signatur entfernen" }).click();
  await sendAs(page, "info");
  await expect(from(page)).toContainText("info@");
  await expect(bodyOf(page)).not.toContainText(TEAM);
  await page.getByRole("button", { name: "Rückgängig", exact: true }).last().click();
  await expect(bodyOf(page)).toContainText(TEAM);
  await expect(bodyOf(page).getByRole("button", { name: "Signatur entfernen" })).toHaveCount(0);
  await discardWritten(page);
});
