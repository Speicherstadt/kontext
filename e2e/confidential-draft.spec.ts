import { expect, type Page, test } from "@playwright/test";
import { autosaveDue, stopwatch } from "./autosave";
import { jmapAs, login, mailsWithSubject, personalAccountId, unique } from "./helpers";
import { giveKey } from "./pgp-key";

/** „Vertraulich senden“ und der Entwurf auf dem Server: an gibt es keinen, wieder aus gibt es einen. */

const TEXT = "Das Gehalt steigt auf 4.200 €.";

const saved = (page: Page) => page.getByText(/Entwurf gespeichert um/);
const lock = (page: Page) => page.getByRole("button", { name: "Vertraulich senden" });

const write = async (page: Page, subject: string) => {
  await login(page);
  await giveKey(page, "jonas");
  await page.goto("/compose");
  await stopwatch(page);
  await page
    .getByRole("combobox", { name: "An", exact: true })
    .fill("ohne-schluessel@example.test");
  await page.keyboard.press(",");
  await page.getByLabel("Betreff").fill(subject);
  await page.getByRole("textbox", { name: "Ihre Nachricht …" }).fill(TEXT);
};

/** Was von der Mail auf dem Server liegt: der Anfang des Texts und die Dateien. */
const onServer = async (subject: string) => {
  const mails = await mailsWithSubject<{ preview: string; attachments: { name: string }[] }>(
    jmapAs("jonas"),
    await personalAccountId("jonas"),
    [subject],
    ["preview", "attachments"],
  );
  return mails.map(({ preview, attachments }) => ({
    preview,
    files: attachments.map((file) => file.name),
  }));
};

/** Hält das nächste Speichern des Entwurfs vor dem Server auf, bis man es freigibt. */
const holdSave = async (page: Page) => {
  const reached = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  let first = true;
  await page.route(/\/jmap/, async (route) => {
    const body = route.request().postData() ?? "";
    if (first && body.includes("Email/set") && body.includes('"create"')) {
      first = false;
      reached.resolve();
      await gate.promise;
    }
    await route.fallback();
  });
  return { reached: reached.promise, release: () => gate.resolve() };
};

// Der Schlüssel bliebe sonst für die Dateien danach in derselben Spur: Beim Verfassen stehen damit
// mehr Knöpfe in der Leiste.
test.afterEach(async ({ page }) => {
  const response = await page.request.delete("/api/pgp/me");
  expect(response.ok()).toBe(true);
});

test("wer „Vertraulich senden“ einschaltet, während gespeichert wird, lässt keinen Entwurf zurück", async ({
  page,
}) => {
  const subject = unique("Gehalt");
  const save = await holdSave(page);
  await write(page, subject);
  await autosaveDue(page);
  await save.reached;
  // Die zweite Speicherung wartet auf die erste.
  await page.getByRole("textbox", { name: "Ihre Nachricht …" }).fill(`${TEXT} Ab Januar.`);
  await autosaveDue(page);
  await lock(page).click();
  save.release();
  // „Senden“ und die Dateien sind erst frei, wenn das Umschalten fertig ist.
  await expect(
    page.getByRole("status").filter({ hasText: "kein Schlüssel bekannt" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
  await expect(page.getByRole("button", { name: "Senden", exact: true })).toBeEnabled();
  await autosaveDue(page);
  expect(await onServer(subject)).toEqual([]);
  await expect(lock(page)).toHaveAttribute("aria-pressed", "true");
});

test("wer eine vertrauliche Mail für einen anderen Bereich verlässt, wird gefragt und lässt keinen Entwurf zurück", async ({
  page,
}) => {
  const subject = unique("Kündigung");
  await write(page, subject);
  await autosaveDue(page);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  await lock(page).click();
  await expect.poll(() => onServer(subject)).toEqual([]);
  const text = page.getByRole("textbox", { name: "Ihre Nachricht …" });
  await text.fill(`${TEXT} Ab Januar.`);
  const calendar = page.getByRole("link", { name: "Kalender", exact: true }).first();
  const question = page.getByRole("alertdialog", { name: "Mail verwerfen?" });
  await calendar.click();
  await question.getByRole("button", { name: "Abbrechen" }).click();
  await expect(question).toHaveCount(0);
  await expect(text).toHaveText(`${TEXT} Ab Januar.`);
  await calendar.click();
  await question.getByRole("button", { name: "Verwerfen" }).click();
  await expect(page).toHaveURL(/\/calendar/);
  await page.waitForTimeout(1500);
  expect(await onServer(subject)).toEqual([]);
});

test("wieder ausgeschaltet, ist die Mail mit ihrer Datei von selbst wieder ein Entwurf", async ({
  page,
}) => {
  const subject = unique("Angebot");
  await write(page, subject);
  await page.locator('form input[type="file"][multiple]:not([accept])').setInputFiles({
    name: "angebot.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Wärmepumpe, 14.800 €"),
  });
  await autosaveDue(page);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  await lock(page).click();
  await expect(saved(page)).toHaveCount(0);
  await expect.poll(() => onServer(subject)).toEqual([]);
  await lock(page).click();
  await autosaveDue(page);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  expect(await onServer(subject)).toEqual([{ preview: TEXT, files: ["angebot.txt"] }]);
});

test("nach „Ohne Schloss senden“ bleibt die Mail beim Schließen als Entwurf", async ({ page }) => {
  const subject = unique("Rückruf");
  await write(page, subject);
  await autosaveDue(page);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  await lock(page).click();
  await expect(saved(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Ohne Schloss senden" }).click();
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  expect(await onServer(subject)).toEqual([{ preview: TEXT, files: [] }]);
});

test("auf dem Handy an, aus und zurück: die Mail bleibt als Entwurf @phone", async ({ page }) => {
  const subject = unique("Termin");
  await write(page, subject);
  await autosaveDue(page);
  await expect.poll(() => onServer(subject), { timeout: 10_000 }).toHaveLength(1);
  await page.getByRole("button", { name: "Weitere Aktionen" }).click();
  const toggle = page.getByRole("menuitemcheckbox", { name: "Vertraulich senden" });
  await toggle.click();
  await expect.poll(() => onServer(subject)).toEqual([]);
  await toggle.click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Zurück", exact: true }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  expect(await onServer(subject)).toEqual([{ preview: TEXT, files: [] }]);
});
