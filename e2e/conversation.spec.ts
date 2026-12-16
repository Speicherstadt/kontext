import { expect, test } from "@playwright/test";
import { address, choose, login, unique } from "./helpers";
import { deliverMail } from "./protocols";
import { mailboxHeading, mailboxNav, openMailbox } from "./sidebar";

test.describe("Unterhaltungen", () => {
  test("zeigt als einzelne Mail frühere und neuere Mails, wer geantwortet hat, und faltet das Zitat", async ({
    page,
    browser,
  }) => {
    const subject = unique("Rückfrage Heizkörper");
    const first = `${crypto.randomUUID()}@kunde.test`;
    await deliverMail({
      from: "lisa@kunde.test",
      fromName: "Lisa Brandt",
      to: address("info"),
      subject,
      body: "Guten Tag, wann können Sie die Heizkörper tauschen?",
      messageId: first,
    });

    // Jonas answers as info@.
    await login(page);
    await openMailbox(page, "info");
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    await page.getByRole("link", { name: /Antworten an Lisa/ }).click();
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Wir melden uns morgen mit einem Termin.");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();

    // The customer answers, quoting.
    await deliverMail({
      from: "lisa@kunde.test",
      fromName: "Lisa Brandt",
      to: address("info"),
      subject: `Re: ${subject}`,
      body: "Danke, Dienstag passt gut.\n\nAm 24.10.2026 schrieb Weber Haustechnik:\n> Wir melden uns morgen mit einem Termin.",
      inReplyTo: first,
    });

    // Anna sees in the list who answered, and the conversation in the mail, as one mail.
    const anna = await (await browser.newContext()).newPage();
    await anna.addInitScript(() =>
      window.localStorage.setItem("kontext.mail.conversation", "single"),
    );
    await login(anna, "anna");
    await openMailbox(anna, "info");
    const list = anna.getByRole("list", { name: "Posteingang" });
    const original = list.getByRole("link", { name: new RegExp(`^(?!.*Re: ).*${subject}`) });
    await expect(original.getByTitle(/^Beantwortet von Jonas Weber/)).toBeVisible();
    await expect(original).toContainText("Jonas ·");

    await list.getByText(`Re: ${subject}`).click();
    const earlier = anna.getByRole("button", {
      name: "2 frühere Nachrichten in dieser Unterhaltung",
    });
    await expect(earlier).toBeVisible();
    await earlier.click();
    const lines = anna.getByRole("region", { name: "Frühere Nachrichten" });
    await expect(lines).toContainText("Lisa Brandt");
    await expect(lines).toContainText("Gesendet");

    const body = anna.frameLocator("iframe");
    await expect(body.getByText("Danke, Dienstag passt gut.")).toBeVisible();
    await expect(body.getByText("Wir melden uns morgen")).toHaveCount(0);
    await anna.getByRole("button", { name: "Zitierten Text anzeigen" }).click();
    await expect(body.getByText("Wir melden uns morgen")).toBeVisible();

    // From the first mail, the answers since are below it.
    // The oldest line is her first mail.
    await lines.getByRole("link").first().click();
    await expect(anna.getByRole("region", { name: "Neuere Nachrichten" })).toContainText(
      "2 neuere Nachrichten in dieser Unterhaltung",
    );
  });

  test("gruppiert auf Wunsch und archiviert die ganze Unterhaltung", async ({ page }) => {
    const subject = unique("Termin Wartung Therme");
    const first = `${crypto.randomUUID()}@kunde.test`;
    const mail = { from: "paul@kunde.test", fromName: "Paul Simon", to: address("info") };
    await deliverMail({ ...mail, subject, body: "Wann kommen Sie?", messageId: first });
    await deliverMail({
      ...mail,
      subject: `Re: ${subject}`,
      body: "Noch eine Frage.",
      inReplyTo: first,
    });
    await login(page);
    await page.goto("/settings?section=appearance");
    await page.getByText("Mails als Unterhaltungen gruppieren").click();
    await page
      .getByRole("link", { name: /^Mail($|, )/ })
      .first()
      .click();
    await openMailbox(page, "info");
    const list = page.getByRole("list", { name: "Posteingang" });
    const line = list.getByRole("link", { name: new RegExp(subject) });
    await expect(line).toHaveCount(1);
    await expect(line).toContainText("2 Mails in dieser Unterhaltung");
    await line.click();
    await page.getByRole("button", { name: "Archivieren" }).click();
    await expect(list.getByText(subject)).toHaveCount(0);
    // Back to single mails: both are in the archive.
    await page.goto("/settings?section=appearance");
    await page.getByText("Mails als Unterhaltungen gruppieren").click();
    await page
      .getByRole("link", { name: /^Mail($|, )/ })
      .first()
      .click();
    // info@ ist von oben noch aufgeklappt (pro Gerät gespeichert); oben bleibt das eigene Postfach.
    await expect(mailboxHeading(page, "info")).toHaveAttribute("aria-expanded", "true");
    await mailboxNav(page, "info").getByRole("link", { name: "Archiv" }).click();
    await expect(page.getByRole("list", { name: "Archiv" }).getByText(subject)).toHaveCount(2);
  });

  test("zeigt die Unterhaltung als Karten, die neueste oben, und antwortet aus dem Kopf", async ({
    page,
  }) => {
    const subject = unique("Angebot Fußbodenheizung");
    const first = `${crypto.randomUUID()}@kunde.test`;
    const customer = { from: "tom@kunde.test", fromName: "Tom Berger", to: address("info") };
    await deliverMail({
      ...customer,
      subject,
      body: "Was kostet die Fußbodenheizung?",
      messageId: first,
    });

    // Jonas answers as info@ (one mail alone, as it came).
    await login(page);
    await openMailbox(page, "info");
    const list = page.getByRole("list", { name: "Posteingang" });
    await list.getByText(subject).click();
    const cards = page.locator("main article[id^='mail-card-']");
    await expect(cards).toHaveCount(1);
    await page.getByRole("link", { name: /Antworten an Tom/ }).click();
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Das Angebot kommt morgen.");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();

    // Tom answers his own first mail, not Jonas' answer.
    await deliverMail({
      ...customer,
      subject: `Re: ${subject}`,
      body: "Und für das Bad oben?",
      inReplyTo: first,
    });
    await list.getByText(`Re: ${subject}`).click();
    await expect(cards).toHaveCount(3);
    const conversation = page.getByRole("region", { name: "Unterhaltung" });
    await expect(conversation).toContainText("3 Nachrichten · Tom Berger, Jonas Weber");

    // Newest on top: Tom's answer, last received, answering his own first mail.
    await expect(cards.nth(0)).toContainText("Zuletzt erhalten");
    await expect(cards.nth(0)).toContainText("Antwort auf Tom Berger");
    await expect(cards.nth(1)).toContainText("Zuletzt gesendet");
    await expect(cards.nth(2)).not.toContainText("Zuletzt");

    // "Antwort auf …" leads to the first mail; a card closes to one line and opens again.
    await cards
      .nth(0)
      .getByRole("button", { name: /Antwort auf Tom Berger/ })
      .click();
    await expect(cards.nth(2)).toBeInViewport();
    await cards.nth(1).getByRole("button", { name: "Einklappen" }).click();
    await expect(cards.nth(1).getByRole("button", { expanded: false })).toContainText(
      "Das Angebot kommt morgen.",
    );
    await cards.nth(1).getByRole("button", { expanded: false }).click();
    await expect(cards.nth(1).getByRole("button", { name: "Einklappen" })).toBeVisible();

    // The head answers the newest mail, from anywhere in the conversation.
    await page.getByRole("link", { name: /Antworten an Tom/ }).click();
    await expect(page.getByLabel("Betreff")).toHaveValue(`Re: ${subject}`);
    await page.getByRole("button", { name: "Verwerfen" }).click();

    // Archive takes the whole conversation out of the inbox.
    await list.getByText(`Re: ${subject}`).click();
    await page.getByRole("button", { name: "Archivieren" }).click();
    await expect(list.getByText(subject)).toHaveCount(0);
  });

  test("ordnet die Karten auf Wunsch mit der ältesten oben", async ({ page }) => {
    const subject = unique("Wartung Solaranlage");
    const first = `${crypto.randomUUID()}@kunde.test`;
    const customer = { from: "eva@kunde.test", fromName: "Eva Roth", to: address("info") };
    await deliverMail({ ...customer, subject, body: "Erste Frage.", messageId: first });
    await deliverMail({
      ...customer,
      subject: `Re: ${subject}`,
      body: "Zweite Frage.",
      inReplyTo: first,
    });
    await login(page);
    await page.goto("/settings?section=appearance");
    await choose(page.getByLabel("Reihenfolge der Karten"), "Älteste oben");
    await page
      .getByRole("link", { name: /^Mail($|, )/ })
      .first()
      .click();
    await openMailbox(page, "info");
    await page.getByRole("list", { name: "Posteingang" }).getByText(`Re: ${subject}`).click();
    const cards = page.locator("main article[id^='mail-card-']");
    await expect(cards).toHaveCount(2);
    // The text is in the card's frame (mail-body.tsx).
    await expect(cards.nth(0).frameLocator("iframe").getByText("Erste Frage.")).toBeVisible();
    await expect(cards.nth(1)).toContainText("Zuletzt erhalten");
  });

  test("antwortet auf dem Handy aus der Leiste unten @phone", async ({ page }) => {
    const subject = unique("Rückruf Heizungstausch");
    const first = `${crypto.randomUUID()}@kunde.test`;
    // To Jonas himself: on the phone his inbox is the first screen.
    const customer = { from: "ben@kunde.test", fromName: "Ben Kurz", to: address("jonas") };
    await deliverMail({ ...customer, subject, body: "Bitte um Rückruf.", messageId: first });
    await deliverMail({
      ...customer,
      subject: `Re: ${subject}`,
      body: "Noch da?",
      inReplyTo: first,
    });
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(`Re: ${subject}`).click();
    await expect(page.locator("main article[id^='mail-card-']")).toHaveCount(2);
    const reply = page.getByRole("link", { name: /Antworten an Ben/ });
    await expect(reply).toBeInViewport();
    await reply.click();
    await expect(page.getByLabel("Betreff")).toHaveValue(`Re: ${subject}`);
  });
});
