/** Interne Notizen an einer Mail im gemeinsamen Postfach (#409). */
import { readFile } from "node:fs/promises";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addMail,
  jmapAs,
  login,
  loginAt,
  mailboxAccountId,
  mailsWithSubject,
  unique,
} from "./helpers";
import { openMailbox } from "./sidebar";

const row = (page: Page, subject: string) =>
  page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("listitem")
    .filter({ hasText: subject });
const notes = (page: Page) => page.getByRole("region", { name: "Interne Notizen" });
const note = (page: Page, text: string) =>
  notes(page).getByRole("article").filter({ hasText: text });

const openAs = async (page: Page, user: string, subject: string) => {
  await login(page, user);
  await openMailbox(page, "info");
  await row(page, subject).getByRole("link").click();
};

const colleague = async (browser: Browser, user: string, subject: string) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await openAs(page, user, subject);
  return { page, context };
};

const write = async (page: Page, text: string) => {
  await page.getByRole("button", { name: "Interne Notiz" }).click();
  await page.getByRole("textbox", { name: "Interne Notiz" }).fill(text);
  await page.getByRole("button", { name: "Speichern" }).click();
};

test("alle im Postfach sehen die Notiz, ändern und löschen kann sie nur, wer sie schrieb", async ({
  page,
  browser,
}) => {
  const subject = unique("Rechnung strittig");
  await addMail("jonas", "info", subject);
  await openAs(page, "jonas", subject);
  const anna = await colleague(browser, "anna", subject);

  // Text bleibt Text, auch wenn er wie HTML aussieht.
  const html = 'Kulanz <img src=x onerror="alert(1)"> <b>zugesagt</b>';
  await write(page, `${html}\nbis Freitag`);
  await expect(note(anna.page, "Kulanz")).toContainText(html, { timeout: 10_000 });
  await expect(note(anna.page, "Kulanz")).toContainText("Jonas");
  await expect(note(anna.page, "Kulanz").locator("img, b")).toHaveCount(0);
  await expect(note(anna.page, "Kulanz").getByRole("button")).toHaveCount(0);
  await expect(row(anna.page, subject)).toContainText("Interne Notiz");

  await note(page, "Kulanz").getByRole("button", { name: "Notiz bearbeiten" }).click();
  await page.getByRole("textbox", { name: "Interne Notiz" }).fill("Kulanz nur bis Montag");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(note(anna.page, "nur bis Montag")).toContainText("bearbeitet", { timeout: 10_000 });

  await note(page, "nur bis Montag").getByRole("button", { name: "Notiz löschen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Notiz löschen" }).click();
  await expect(notes(anna.page).getByRole("article")).toHaveCount(0, { timeout: 10_000 });
  await anna.context.close();
});

test("dieselbe Notiz in zwei Fenstern: das zweite fragt, ehe es überschreibt", async ({
  page,
  browser,
}) => {
  const subject = unique("Zwei Fenster");
  await addMail("jonas", "info", subject);
  await openAs(page, "jonas", subject);
  await write(page, "Kulanz bis Freitag");
  await expect(note(page, "bis Freitag")).toBeVisible();
  const other = await colleague(browser, "jonas", subject);
  const change = async (who: Page, text: string) => {
    await who.getByRole("button", { name: "Notiz bearbeiten" }).click();
    await who.getByRole("textbox", { name: "Interne Notiz" }).fill(text);
  };
  const save = (who: Page) => who.getByRole("button", { name: "Speichern" }).click();
  await change(page, "Kulanz bis Montag");
  await change(other.page, "Kulanz abgelehnt");
  await save(other.page);
  await expect(note(other.page, "abgelehnt")).toBeVisible();

  await save(page);
  const question = page.getByRole("alertdialog", { name: "Notiz überschreiben?" });
  await expect(question).toContainText("Kulanz abgelehnt");
  await question.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.getByRole("textbox", { name: "Interne Notiz" })).toHaveValue(
    "Kulanz bis Montag",
  );
  await save(page);
  await question.getByRole("button", { name: "Überschreiben" }).click();
  await expect(note(other.page, "bis Montag")).toBeVisible({ timeout: 10_000 });
  // Danach ist es wieder die eigene: Die nächste Änderung fragt nicht.
  await change(page, "Kulanz bis Dienstag");
  await save(page);
  await expect(note(page, "bis Dienstag")).toBeVisible();
  await expect(question).toHaveCount(0);
  await other.context.close();
});

test("zwei Notizen im selben Moment bleiben beide, neben der Zuweisung", async ({
  page,
  browser,
}) => {
  const subject = unique("Beide gleichzeitig");
  await addMail("jonas", "info", subject);
  await openAs(page, "jonas", subject);
  const anna = await colleague(browser, "anna", subject);
  for (const [who, text] of [
    [page, "Notiz von Jonas"],
    [anna.page, "Notiz von Anna"],
  ] as const) {
    await who.getByRole("button", { name: "Interne Notiz" }).click();
    await who.getByRole("textbox", { name: "Interne Notiz" }).fill(text);
  }
  await Promise.all(
    [page, anna.page].map((who) => who.getByRole("button", { name: "Speichern" }).click()),
  );
  await page.getByRole("button", { name: "Zuweisen" }).click();
  await page.getByRole("menuitemradio", { name: "Mir zuweisen" }).click();
  for (const who of [page, anna.page]) {
    await expect(note(who, "Notiz von Jonas")).toBeVisible({ timeout: 10_000 });
    await expect(note(who, "Notiz von Anna")).toBeVisible();
    await expect(who.getByRole("article").getByText("Zugewiesen an Jonas")).toBeVisible();
  }
  await anna.context.close();
});

test("die Notiz geht nicht hinaus: Antwort, Weiterleitung, .eml", async ({ page }) => {
  const subject = unique("Bleibt intern");
  const secret = "Kunde ist schwierig";
  await addMail("jonas", "info", subject);
  await openAs(page, "jonas", subject);
  await write(page, secret);
  await expect(note(page, secret)).toBeVisible();

  const compose = page.getByRole("form", { name: "Neue Mail" });
  for (const name of ["reply", "forward"]) {
    await page.locator(`article a[href*="compose=${name}"]:visible`).last().click();
    await expect(compose).toContainText("Eine Mail nur für diesen Test.");
    await expect(compose).not.toContainText(secret);
    await compose.getByRole("button", { name: "Verwerfen" }).click();
    await expect(compose).toHaveCount(0);
  }

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Weitere Aktionen" }).first().click();
  await page.getByRole("menuitem", { name: "Als .eml speichern" }).click();
  const file = await readFile(await (await download).path(), "utf8");
  expect(file).toContain(subject);
  expect(file).not.toContain(secret);
  // Gespeichert ist sie an der Mail, nicht in ihr.
  const [stored] = await mailsWithSubject<{ metadata: object }>(
    jmapAs("anna"),
    await mailboxAccountId("anna", "info"),
    [subject],
    ["metadata"],
    {
      using: [
        "urn:ietf:params:jmap:core",
        "urn:ietf:params:jmap:mail",
        "urn:ietf:params:jmap:metadata",
      ],
    },
  );
  expect(JSON.stringify(stored!.metadata)).toContain(secret);
});

test("im eigenen Postfach gibt es keine Notizen", async ({ page }) => {
  const subject = unique("Nur meine Mail");
  await addMail("jonas", "jonas", subject);
  await login(page, "jonas");
  await row(page, subject).getByRole("link").click();
  await expect(page.getByRole("link", { name: /Antworten an/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Interne Notiz" })).toHaveCount(0);
});

test("am Handy: schreiben, mit dem Daumen ändern und löschen @phone", async ({ page }) => {
  const subject = unique("Notiz am Handy");
  await addMail("jonas", "info", subject);
  await loginAt(page, `/mail/${await mailboxAccountId("jonas", "info")}/inbox`, "jonas");
  await row(page, subject).getByRole("link").click();
  await write(page, "Kunde ruft zurück");
  const edit = note(page, "Kunde ruft").getByRole("button", { name: "Notiz bearbeiten" });
  const remove = note(page, "Kunde ruft").getByRole("button", { name: "Notiz löschen" });
  for (const button of [edit, remove]) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await edit.tap();
  await page.getByRole("textbox", { name: "Interne Notiz" }).fill("Kunde rief schon an");
  await page.getByRole("button", { name: "Speichern" }).tap();
  await expect(note(page, "rief schon an")).toContainText("(bearbeitet)");
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(row(page, subject)).toContainText("Interne Notiz");
  await row(page, subject).getByRole("link").click();
  await note(page, "rief schon an").getByRole("button", { name: "Notiz löschen" }).tap();
  await page.getByRole("alertdialog").getByRole("button", { name: "Notiz löschen" }).tap();
  await expect(notes(page).getByRole("article")).toHaveCount(0);
});
