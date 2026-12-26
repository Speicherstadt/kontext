import { expect, type Page, test } from "@playwright/test";
import { updateIdentity } from "../src/jmap/settings";
import { autosaveDue, stopwatch } from "./autosave";
import {
  address,
  jmapAs,
  login,
  loginAt,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";

/** Senden, wenn sich der Entwurf auf dem Server gerade ändert: Die Mail geht genau einmal hinaus. */

const saved = (page: Page) => page.getByText(/Entwurf gespeichert um/);
const text = (page: Page) => page.getByRole("textbox", { name: "Ihre Nachricht …" });

const write = async (page: Page, subject: string) => {
  await loginAt(page, "/compose");
  await fillIn(page, subject);
};

const fillIn = async (page: Page, subject: string) => {
  await stopwatch(page);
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
  await autosaveDue(page);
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
  await autosaveDue(page);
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
  await autosaveDue(page);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  const jmap = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const [draft] = await mailsWithSubject(jmap, accountId, [subject], []);
  await jmap.call("Email/set", { accountId, destroy: [draft!.id] });
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  expect(await onServer(subject)).toEqual([{ draft: false, files: [] }]);
});

const DRAFT = [{ draft: true, files: [] }];

test("wer gleich nach dem Tippen den Bereich wechselt, behält den Entwurf", async ({ page }) => {
  const subject = unique("Angebot");
  await write(page, subject);
  await page.getByRole("link", { name: "Kalender", exact: true }).first().click();
  await expect(page).toHaveURL(/\/calendar/);
  await expect.poll(() => onServer(subject)).toEqual(DRAFT);
});

test("auch über „Zurück“ im Browser, und nach dem Speichern jede weitere Änderung @phone", async ({
  page,
}) => {
  const subject = unique("Zurück");
  await login(page);
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await fillIn(page, subject);
  await autosaveDue(page);
  await expect(saved(page)).toBeVisible({ timeout: 10_000 });
  const second = `${subject} neu`;
  await page.getByLabel("Betreff").fill(second);
  await page.goBack();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  await expect.poll(() => onServer(second)).toEqual(DRAFT);
  // Der alte Stand ist ersetzt, nicht daneben liegen geblieben (die Suche trifft beide Betreffe).
  expect(await onServer(subject)).toHaveLength(1);
});

test("wer sich gleich nach dem Tippen abmeldet, behält den Entwurf", async ({ page }) => {
  const subject = unique("Feierabend");
  await write(page, subject);
  await page
    .getByRole("button", { name: address("jonas") })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(() => onServer(subject)).toEqual(DRAFT);
});

test("Verworfenes taucht nach dem Wechsel nicht wieder als Entwurf auf", async ({ page }) => {
  const subject = unique("Weg damit");
  await write(page, subject);
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Verwerfen" }).click();
  await expect(page.getByRole("form", { name: "Neue Mail" })).toHaveCount(0);
  await page.getByRole("link", { name: "Kalender", exact: true }).first().click();
  await expect(page).toHaveURL(/\/calendar/);
  await autosaveDue(page);
  expect(await onServer(subject)).toEqual([]);
});

test("lässt sich der Entwurf nicht speichern, bleibt die Mail offen", async ({ page }) => {
  const subject = unique("Offline");
  await write(page, subject);
  await page.route(/\/jmap/, (route) =>
    isSaveOf(route.request().postData(), subject) ? route.abort() : route.fallback(),
  );
  await page.getByRole("link", { name: "Kalender", exact: true }).first().click();
  await expect(page.getByText(/Entwurf ließ sich nicht speichern/)).toBeVisible();
  await expect(page.getByLabel("Betreff")).toHaveValue(subject);
});

test("wer nichts geschrieben hat, hinterlässt keinen Entwurf, auch mit Signatur", async ({
  page,
}) => {
  const client = jmapAs("jonas");
  const accountId = await personalAccountId("jonas");
  const { list } = await client.call<{
    list: { id: string; email: string; htmlSignature?: string; textSignature?: string }[];
  }>("Identity/get", { accountId, ids: null });
  const own = list.find(({ email }) => email.startsWith("jonas@"))!;
  const sign = (htmlSignature: string, textSignature: string) =>
    updateIdentity(client, accountId, own.id, { htmlSignature, textSignature });
  const greeting = unique("Gruß");
  await sign(`<p>${greeting}</p>`, greeting);
  try {
    await loginAt(page, "/compose");
    await expect(text(page)).toContainText(greeting);
    await page.getByRole("link", { name: "Kalender", exact: true }).first().click();
    await expect(page).toHaveURL(/\/calendar/);
    const { ids } = await client.call<{ ids: string[] }>("Email/query", {
      accountId,
      filter: { hasKeyword: "$draft" },
      sort: [{ property: "receivedAt", isAscending: false }],
      limit: 5,
    });
    const newest = await client.call<{ list: { preview: string }[] }>("Email/get", {
      accountId,
      ids,
      properties: ["preview"],
    });
    expect(newest.list.map(({ preview }) => preview).join()).not.toContain(greeting);
  } finally {
    await sign(own.htmlSignature ?? "", own.textSignature ?? "");
  }
});
