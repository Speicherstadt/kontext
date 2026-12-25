/** Wer eine Mail eines gemeinsamen Postfachs gerade offen hat oder beantwortet (#408). */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { addMail, login, mailboxAccountId, unique } from "./helpers";
import { openMailbox } from "./sidebar";

const row = (page: Page, subject: string) =>
  page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("listitem")
    .filter({ hasText: subject });

const readersNote = (page: Page) => page.getByRole("status", { name: "Gerade an dieser Mail" });

/** Eine zweite Person in einem eigenen Browser, mit dem Posteingang von info@. */
const colleague = async (browser: Browser, user: string) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, user);
  await openMailbox(page, "info");
  return { page, context };
};

test("zeigt, wer die Mail liest und wer antwortet, und fragt einmal", async ({ page, browser }) => {
  const subject = unique("Anfrage Heizung");
  await addMail("jonas", "info", subject);
  await login(page, "jonas");
  await openMailbox(page, "info");
  const anna = await colleague(browser, "anna");

  await row(anna.page, subject).getByRole("link").click();
  // In der Liste ein Zeichen mit Text für Screenreader, noch bevor Jonas die Mail öffnet.
  await expect(row(page, subject)).toContainText("Anna", { timeout: 10_000 });
  await row(page, subject).getByRole("link").click();
  await expect(readersNote(page)).toContainText(/Anna.* liest das auch/);
  await expect(readersNote(anna.page)).toContainText(/Jonas.* liest das auch/);

  await anna.page.getByRole("link", { name: /Antworten an/ }).click();
  await expect(readersNote(page)).toContainText(/Anna.* antwortet gerade/);

  // Jonas antwortet trotzdem: eine Frage; „Abbrechen“ führt zurück zur Mail.
  const reply = page.getByRole("link", { name: /Antworten an/ });
  await reply.click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(/Anna.* antwortet gerade/);
  await question.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  await reply.click();
  await question.getByRole("button", { name: "Trotzdem antworten" }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toBeVisible();
  await expect(question).toHaveCount(0);
  await page
    .getByRole("form", { name: "Neue Mail" })
    .getByRole("button", { name: "Verwerfen" })
    .click();

  // Anna verwirft: bei Jonas liest sie wieder nur.
  await anna.page
    .getByRole("form", { name: "Neue Mail" })
    .getByRole("button", { name: "Verwerfen" })
    .click();
  await expect(readersNote(page)).toContainText(/Anna.* liest das auch/);
  // Schließt sie den Browser, verschwindet sie.
  await anna.page.close({ runBeforeUnload: false });
  await expect(readersNote(page)).toHaveText("", { timeout: 10_000 });
  await anna.context.close();
});

test("sagt jemandem ohne das Postfach nichts", async ({ page, browser }) => {
  const subject = unique("Nur für das Team");
  await addMail("jonas", "info", subject);
  const info = await mailboxAccountId("jonas", "info");
  // Max ist in keinem gemeinsamen Postfach; alles, was seine Live-Verbindung hört, wird gesammelt.
  await page.addInitScript(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    const Source = window.EventSource;
    window.EventSource = class extends Source {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        this.addEventListener("mail-readers", (event) => heard.push(event.data));
      }
    };
  });
  await login(page, "max");
  const anna = await colleague(browser, "anna");
  const told = anna.page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/mail-readers") && response.request().method() === "POST",
  );
  await row(anna.page, subject).getByRole("link").click();
  expect((await told).status()).toBe(200);
  const state = await page.request.get("/api/mail-readers");
  expect(Object.keys((await state.json()).accounts)).not.toContain(info);
  const report = await page.request.post("/api/mail-readers", {
    headers: { origin: new URL(page.url()).origin },
    data: { tab: "x", mail: { accountId: info, emailId: "a", threadId: "a", state: "open" } },
  });
  expect(report.status()).toBe(404);
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => Reflect.get(window, "heard"))).toEqual([]);
  await anna.context.close();
});

test("im eigenen Postfach meldet die App nichts", async ({ page }) => {
  const subject = unique("Nur für mich");
  await addMail("jonas", "jonas", subject);
  await login(page, "jonas");
  const reports: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/mail-readers") && request.method() === "POST")
      reports.push(request.postData() ?? "");
  });
  await row(page, subject).getByRole("link").click();
  await expect(page.getByRole("link", { name: /Antworten an/ })).toBeVisible();
  await page.waitForTimeout(2_000);
  expect(reports).toEqual([]);
});

test("am Handy: Zeichen in der Liste, Satz über der Mail, eine Frage vor der Antwort @phone", async ({
  page,
  browser,
}) => {
  const subject = unique("Handy Heizung");
  await addMail("jonas", "info", subject);
  const info = await mailboxAccountId("jonas", "info");
  await login(page, "jonas");
  await page.goto(`/mail/${info}/inbox`);
  await expect(row(page, subject)).toBeVisible();
  const context = await browser.newContext();
  const anna = await context.newPage();
  await login(anna, "anna");
  await anna.goto(`/mail/${info}/inbox`);
  await row(anna, subject).getByRole("link").click();
  await anna.getByRole("link", { name: /Antworten an/ }).click();
  await expect(row(page, subject)).toContainText(/Anna.* antwortet gerade/, { timeout: 10_000 });

  await row(page, subject).getByRole("link").click();
  await expect(readersNote(page)).toContainText(/Anna.* antwortet gerade/);
  await page.getByRole("link", { name: /Antworten an/ }).click();
  const question = page.getByRole("alertdialog");
  // „Zurück“ am Gerät nimmt die Frage mit.
  await expect(question).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("link", { name: /Antworten an/ })).toBeVisible();
  await expect(question).toHaveCount(0);
  await page.getByRole("link", { name: /Antworten an/ }).click();
  await question.getByRole("button", { name: "Trotzdem antworten" }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toBeVisible();
  await expect(question).toHaveCount(0);
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  await context.close();
});
