import { expect, type Page, test } from "@playwright/test";
import { jmapAs, login, mailsWithSubject, personalAccountId, unique } from "./helpers";

/** Senden, wenn sich der Entwurf auf dem Server gerade ändert: Die Mail geht genau einmal hinaus. */

const saved = (page: Page) => page.getByText(/Entwurf gespeichert um/);
const text = (page: Page) => page.getByRole("textbox", { name: "Ihre Nachricht …" });

const write = async (page: Page, subject: string) => {
  await login(page);
  await page.goto("/compose");
  await page.getByRole("combobox", { name: "An", exact: true }).fill("anna@weber-haustechnik.test");
  await page.keyboard.press(",");
  await page.getByLabel("Betreff").fill(subject);
  await text(page).fill("Hallo Anna");
};

/** Was mit dem Betreff im eigenen Postfach liegt: ob als Entwurf, und die Dateien. */
const onServer = async (subject: string) => {
  const mails = await mailsWithSubject<{
    keywords: Record<string, boolean>;
    attachments: { name: string }[];
  }>(jmapAs("jonas"), await personalAccountId("jonas"), [subject], ["keywords", "attachments"]);
  return mails.map(({ keywords, attachments }) => ({
    draft: Boolean(keywords.$draft),
    files: attachments.map((file) => file.name),
  }));
};

const isSaveOf = (body: string | null, content: string) =>
  Boolean(body?.includes('"create"') && body.includes("Email/set") && body.includes(content));

test("Senden, während gespeichert wird, nimmt den Anhang aus dem neuen Entwurf mit", async ({
  page,
}) => {
  const subject = unique("Plan");
  await write(page, subject);
  await page.locator('form input[type="file"][multiple]:not([accept])').setInputFiles({
    name: "plan.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(`Grundriss ${subject}`),
  });
  // Danach liegt die Datei im Entwurf, und jede weitere Speicherung ersetzt ihn.
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  const reached = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  await page.route(/\/jmap/, async (route) => {
    if (isSaveOf(route.request().postData(), "Zweite Fassung")) {
      reached.resolve();
      await gate.promise;
    }
    await route.fallback();
  });
  await page.waitForTimeout(1000);
  await text(page).fill("Zweite Fassung");
  await reached.promise;
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(page.getByRole("button", { name: "Senden", exact: true })).toHaveCount(0);
  gate.resolve();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  expect(await onServer(subject)).toEqual([{ draft: false, files: ["plan.txt"] }]);
});

test("ist der Entwurf anderswo gelöscht, meldet Senden keinen Fehler", async ({ page }) => {
  const subject = unique("Rückfrage");
  await write(page, subject);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  const jmap = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const [draft] = await mailsWithSubject(jmap, accountId, [subject], []);
  await jmap.call("Email/set", { accountId, destroy: [draft!.id] });
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  expect(await onServer(subject)).toEqual([{ draft: false, files: [] }]);
});
