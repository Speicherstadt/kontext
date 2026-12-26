import { expect, type Page, test } from "@playwright/test";
import { address, choose, login, loginAt, unique } from "./helpers";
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

    // Anna sieht in der Liste, wer geantwortet hat, und die Unterhaltung als eine Mail.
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
    await loginAt(page, "/settings?section=appearance");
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
    // Die Liste blendet sie sofort aus; das Neuladen gleich bräche die Anfrage sonst ab.
    const moved = page.waitForResponse((response) =>
      /"Email\/set".*mailboxIds/.test(response.request().postData() ?? ""),
    );
    await page.getByRole("button", { name: "Archivieren" }).click();
    await expect(list.getByText(subject)).toHaveCount(0);
    await moved;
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

  test("zeigt die Unterhaltung als Karten, die neueste oben, und antwortet unter ihr", async ({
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

    // Jonas antwortet als info@ (eine Mail allein, wie sie kam).
    await login(page);
    await openMailbox(page, "info");
    const list = page.getByRole("list", { name: "Posteingang" });
    await list.getByText(subject).click();
    const cards = page.locator("main li[id^='mail-card-']");
    await expect(cards).toHaveCount(1);
    await page.getByRole("link", { name: /Antworten an Tom/ }).click();
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Das Angebot kommt morgen.");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();

    // Tom antwortet auf seine eigene erste Mail, nicht auf die Antwort von Jonas.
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

    // Neueste oben: Toms Antwort, zuletzt erhalten, auf seine eigene erste Mail.
    await expect(cards.nth(0)).toContainText("Zuletzt erhalten");
    await expect(cards.nth(0)).toContainText("Antwort auf eine frühere Mail: Tom Berger");
    await expect(cards.nth(1)).toContainText("Zuletzt gesendet");
    await expect(cards.nth(2)).not.toContainText("Zuletzt");

    // Offen ist nur die neue Antwort; die beiden gelesenen stehen als Zeile da.
    await expect(cards.nth(1).getByRole("button", { expanded: false })).toContainText(
      "Das Angebot kommt morgen.",
    );
    await expect(cards.nth(2).getByRole("button", { expanded: false })).toBeVisible();
    // Die Antwort steht unter der neuesten Karte.
    await expect(cards.nth(0).getByRole("link", { name: /Antworten an Tom/ })).toBeVisible();

    // „Antwort auf …“ öffnet die erste Mail und führt hin; eine Zeile geht auf und wieder zu.
    await cards
      .nth(0)
      .getByRole("button", { name: /Antwort auf eine frühere Mail: Tom Berger/ })
      .click();
    await expect(cards.nth(2)).toBeInViewport();
    await expect(cards.nth(2).getByRole("button", { name: "Einklappen" })).toBeVisible();
    await cards.nth(1).getByRole("button", { expanded: false }).click();
    await expect(cards.nth(1).getByRole("button", { name: "Einklappen" })).toBeVisible();
    await cards.nth(1).getByRole("button", { name: "Einklappen" }).click();
    await expect(cards.nth(1).getByRole("button", { expanded: false })).toBeVisible();

    // Die Antwort geht an die neueste Mail, auch wenn eine ältere gewählt ist; die bleibt gewählt.
    await list.getByText(subject, { exact: true }).click();
    await page.getByRole("link", { name: /Antworten an Tom/ }).click();
    await expect(page.getByLabel("Betreff")).toHaveValue(`Re: ${subject}`);
    await page.getByRole("button", { name: "Verwerfen" }).click();
    await expect(list.locator("a[aria-current]")).toContainText("Was kostet die Fußbodenheizung?");

    // Archivieren nimmt die ganze Unterhaltung aus dem Posteingang.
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
    await loginAt(page, "/settings?section=appearance");
    await choose(page.getByLabel("Reihenfolge der Karten"), "Älteste oben");
    await page
      .getByRole("link", { name: /^Mail($|, )/ })
      .first()
      .click();
    await openMailbox(page, "info");
    await page.getByRole("list", { name: "Posteingang" }).getByText(`Re: ${subject}`).click();
    const cards = page.locator("main li[id^='mail-card-']");
    await expect(cards).toHaveCount(2);
    // Der Text steht im Frame der Karte (mail-body.tsx).
    await expect(cards.nth(0).frameLocator("iframe").getByText("Erste Frage.")).toBeVisible();
    await expect(cards.nth(1)).toContainText("Zuletzt erhalten");
  });

  test("antwortet auf dem Handy aus der Leiste unten @phone", async ({ page }) => {
    const subject = unique("Rückruf Heizungstausch");
    const first = `${crypto.randomUUID()}@kunde.test`;
    // An Jonas selbst: am Handy ist sein Posteingang der erste Bildschirm.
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
    await expect(page.locator("main li[id^='mail-card-']")).toHaveCount(2);
    const reply = page.getByRole("link", { name: /Antworten an Ben/ });
    await expect(reply).toBeInViewport();
    await reply.click();
    await expect(page.getByLabel("Betreff")).toHaveValue(`Re: ${subject}`);
  });

  /**
   * Scrollt eine lange Mail; danach ist der Betreff am Handy weg, am Desktop steht er noch oben.
   * Ihr Name enthält nicht „Betreff“: Sie bleibt liegen, und andere Tests suchen das Feld so.
   */
  const scrollLongMail = async (page: Page) => {
    const subject = unique(
      "Heizlast Neubau Lindenstraße mit Fußbodenheizung und Warmwasserspeicher im Keller",
    );
    const body = Array.from({ length: 80 }, (_, index) => `Zeile ${index + 1}`).join("\n\n");
    await deliverMail({
      from: "ben@kunde.test",
      fromName: "Ben Kurz",
      to: address("jonas"),
      subject,
      body,
    });
    await login(page);
    await page.getByRole("list", { name: "Posteingang" }).getByText(subject).click();
    const heading = page.getByRole("heading", { name: subject });
    await expect(heading).toBeInViewport();
    const article = page.locator("main article");
    await expect
      .poll(() => article.evaluate((element) => element.scrollHeight - element.clientHeight))
      .toBeGreaterThan(1000);
    await article.evaluate((element) => element.scrollTo(0, 600));
    return { heading, article };
  };

  test("der Betreff scrollt am Handy mit weg und ist oben wieder da @phone", async ({ page }) => {
    const { heading, article } = await scrollLongMail(page);
    await expect(heading).not.toBeInViewport();
    await article.evaluate((element) => element.scrollTo(0, 0));
    await expect(heading).toBeInViewport();
  });

  test("„Antwort auf …“ führt am Handy an den Anfang der offenen Mail @phone", async ({ page }) => {
    const subject = unique("Rohrbruch Keller");
    const first = `${crypto.randomUUID()}@kunde.test`;
    const customer = { from: "ben@kunde.test", fromName: "Ben Kurz", to: address("jonas") };
    const lines = Array.from({ length: 40 }, (_, index) => `Zeile ${index + 1}`).join("\n\n");
    await deliverMail({ ...customer, subject, body: `Erste\n\n${lines}`, messageId: first });
    // Die dritte Mail antwortet auf die erste, nicht auf die zweite davor.
    for (const name of ["Zweite", "Dritte"]) {
      const body = `${name}\n\n${lines}`;
      await deliverMail({ ...customer, subject: `Re: ${subject}`, body, inReplyTo: first });
    }
    await login(page);
    await page
      .getByRole("list", { name: "Posteingang" })
      .getByText(`Re: ${subject}`)
      .first()
      .click();
    const cards = page.locator("main li[id^='mail-card-']");
    await expect(cards).toHaveCount(3);
    // Alle sind ungelesen, also offen; erst mit ihrem Text sind sie so hoch, wie sie bleiben.
    for (const index of [0, 1, 2]) {
      await expect
        .poll(() => cards.nth(index).evaluate((card) => card.clientHeight))
        .toBeGreaterThan(1000);
    }
    await cards
      .nth(0)
      .getByRole("button", { name: /Antwort auf eine frühere Mail/ })
      .click();
    await expect(cards.nth(2)).toBeFocused();
    const gap = () =>
      cards.nth(2).evaluate((card) => {
        const top = card.closest("article")!.getBoundingClientRect().top;
        return card.getBoundingClientRect().top - top;
      });
    // Dicht unter der Symbolleiste, ohne den Platz für den Kopf, der hier nicht mehr steht.
    await expect.poll(gap).toBeLessThan(40);
    expect(await gap()).toBeGreaterThanOrEqual(0);
  });

  test("der Betreff bleibt am Desktop beim Scrollen stehen", async ({ page }) => {
    const { heading } = await scrollLongMail(page);
    await expect(heading).toBeInViewport();
  });
});
