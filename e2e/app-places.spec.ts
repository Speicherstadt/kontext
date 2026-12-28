/** Beim Zurückwechseln in eine App ist man, wo man war; ein zweiter Klick führt zur Standardansicht. */
import { expect, type Page, test } from "@playwright/test";
import { newChannel } from "./chat-helpers";
import { addMail, address, findMail, findMails, login, removeMails, unique } from "./helpers";
import { deliverMail } from "./protocols";

const app = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Apps" })
    .getByRole("link", { name: new RegExp(`^${name}($|, )`) });

const leave = async (page: Page) => {
  await app(page, "Start").click();
  await expect(page).toHaveURL(/\/start$/);
};

test("Kalender: Ansicht und Tag, auch mit dem Kürzel; der zweite Klick zeigt heute", async ({
  page,
}) => {
  await login(page);
  await page.goto("/calendar?view=month&date=2027-03-10");
  await expect(page.getByRole("link", { name: "Monat", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await leave(page);
  await page.keyboard.press("2");
  await expect(page).toHaveURL(/view=month/);
  await expect(page).toHaveURL(/date=2027-03-10/);
  await app(page, "Kalender").click();
  await expect(page).toHaveURL(/\/calendar$/);
  // Noch ein Klick ändert nichts: „Zurück“ führt gleich zum gemerkten Monat.
  await app(page, "Kalender").click();
  await page.goBack();
  await expect(page).toHaveURL(/view=month/);
  await page.goForward();
  await expect(page).toHaveURL(/\/calendar$/);
  await leave(page);
  await app(page, "Kalender").click();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("Aufgaben: die Ansicht", async ({ page }) => {
  await login(page);
  await page.goto("/tasks?show=upcoming");
  await expect(app(page, "Aufgaben")).toHaveAttribute("aria-current", "page");
  await leave(page);
  await app(page, "Aufgaben").click();
  await expect(page).toHaveURL(/show=upcoming/);
  await app(page, "Aufgaben").click();
  await expect(page.getByRole("heading", { name: "Meine Aufgaben" })).toBeVisible();
});

test("Kontakte: der offene Kontakt", async ({ page }) => {
  await login(page);
  await app(page, "Kontakte").click();
  await page.getByRole("link", { name: /Petra Keller/ }).click();
  const heading = page.getByRole("heading", { name: "Petra Keller" });
  await expect(heading).toBeVisible();
  await leave(page);
  await app(page, "Kontakte").click();
  await expect(heading).toBeVisible();
  await app(page, "Kontakte").click();
  await expect(heading).toBeHidden();
});

test("Chat: die Unterhaltung, auch mit dem Kürzel; der zweite Klick schließt sie", async ({
  page,
}) => {
  await login(page);
  const slug = await newChannel(page, []);
  const heading = page.getByRole("heading", { name: `# ${slug}` });
  await leave(page);
  await app(page, "Chat").click();
  await expect(heading).toBeVisible();
  await leave(page);
  await page.keyboard.press("5");
  await expect(heading).toBeVisible();
  await app(page, "Chat").click();
  await expect(heading).toBeHidden();
});

test("Mail: die offene Mail, und eine als ungelesen markierte bleibt es", async ({ page }) => {
  const subject = unique("Angebot Rückkehr");
  await deliverMail({
    from: "erika@kunde.test",
    fromName: "Erika Test",
    to: address("jonas"),
    subject,
    body: "Anbei das Angebot.",
  });
  await login(page);
  const row = page.getByRole("list", { name: "Posteingang" }).getByRole("link", {
    name: new RegExp(subject),
  });
  const heading = page.getByRole("heading", { name: subject });
  const seen = async () => (await findMail("jonas", subject))?.keywords.includes("$seen");
  await row.click();
  await expect(heading).toBeVisible();
  await expect.poll(seen).toBe(true);
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Als ungelesen markieren" }).click();
  await expect.poll(seen).toBe(false);

  await leave(page);
  await app(page, "Mail").click();
  await expect(heading).toBeVisible();
  // So lange, wie das Markieren beim Öffnen sonst höchstens braucht.
  await page.waitForTimeout(1500);
  expect(await seen()).toBe(false);
  // Auch, wenn man wieder geht: Die Adresse nennt dann schon die nächste Seite.
  await leave(page);
  await page.waitForTimeout(1500);
  expect(await seen()).toBe(false);

  await app(page, "Mail").click();
  await expect(heading).toBeVisible();
  await app(page, "Mail").click();
  await expect(heading).toBeHidden();
  await expect(page).toHaveURL(/\/inbox$/);
});

test("Mail: noch ein Klick im Posteingang ändert nichts am Verlauf", async ({ page }) => {
  await login(page);
  await app(page, "Start").click();
  await expect(page).toHaveURL(/\/start$/);
  await app(page, "Mail").click();
  await expect(page).toHaveURL(/\/inbox$/);
  await app(page, "Mail").click();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/inbox$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/start$/);
});

test("Mail: eine andere Karte der Unterhaltung bleibt ungelesen", async ({ page }) => {
  const subject = unique("Zwei Karten");
  const first = `${crypto.randomUUID()}@kunde.test`;
  const from = { from: "erika@kunde.test", fromName: "Erika Test", to: address("jonas") };
  await deliverMail({ ...from, subject, body: "Erste.", messageId: first });
  await deliverMail({ ...from, subject: `Re: ${subject}`, body: "Zweite.", inReplyTo: first });
  await login(page);
  const seen = async () =>
    (await findMails("jonas", "jonas", [subject]))
      .map(
        ({ subject: name, keywords }) =>
          `${name.startsWith("Re:") ? "zweite" : "erste"} ${keywords.includes("$seen")}`,
      )
      .sort();
  await page.getByRole("list", { name: "Posteingang" }).getByText(`Re: ${subject}`).click();
  await expect.poll(seen).toEqual(["erste true", "zweite true"]);
  const card = page.locator("[id^=mail-card-]:not([aria-current])");
  await card.getByRole("button", { name: "Mehr zu dieser Mail" }).click();
  await page.getByRole("menuitem", { name: "Als ungelesen markieren" }).click();
  await expect.poll(seen).toEqual(["erste false", "zweite true"]);
  await app(page, "Start").click();
  await expect(page).toHaveURL(/\/start$/);
  await page.waitForTimeout(1500);
  expect(await seen()).toEqual(["erste false", "zweite true"]);
  await app(page, "Mail").click();
  await expect(card).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await seen()).toEqual(["erste false", "zweite true"]);
});

test("Mail: aus einem gelöschten Kontakt zurück in die Mail eines gemeinsamen Postfachs", async ({
  page,
}) => {
  const subject = unique("Anfrage an info");
  await deliverMail({
    from: "erika@kunde.test",
    fromName: "Erika Test",
    to: address("info"),
    subject,
    body: "Hallo.",
  });
  await login(page);
  await page.goto("/mail/all/inbox");
  await page.getByText(subject).first().click();
  const heading = page.getByRole("heading", { name: subject });
  await expect(heading).toBeVisible();
  await expect(page).toHaveURL(/account=/);
  // Ein Link auf einen Kontakt, den es nicht mehr gibt (ohne die Seite neu zu laden).
  await page.evaluate(() => {
    window.history.pushState({}, "", "/contacts?id=weg");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByRole("heading", { name: "Kontakte" }).first()).toBeVisible();
  await page.waitForTimeout(1000);
  await app(page, "Mail").click();
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/account=/);
  await expect(heading).toBeVisible();
});

test("Dokumente: der zweite Klick zeigt die Startseite, nicht bei Ungespeichertem", async ({
  page,
}) => {
  await login(page, "anna");
  await app(page, "Dokumente").click();
  const frame = page.frameLocator('iframe[src*="embedded=kontext"]');
  await frame.getByRole("link", { name: "Zuletzt" }).click();
  await expect(page).toHaveURL(/\/documents\/recent$/);
  await leave(page);
  await app(page, "Dokumente").click();
  await expect(page).toHaveURL(/\/documents\/recent$/);

  await frame.getByRole("button", { name: "Ändern" }).click();
  await app(page, "Dokumente").click();
  await expect(page).toHaveURL(/\/documents\/recent$/);
  await frame.getByRole("button", { name: "Speichern" }).click();
  await expect(app(page, "Dokumente")).toHaveAccessibleName("Dokumente");
  await app(page, "Dokumente").click();
  await expect(page).toHaveURL(/\/documents$/);
  await expect(frame.locator("#path")).toHaveText("/");
});

test("am Handy führt eine inzwischen gelöschte Mail zur Liste @phone", async ({ page }) => {
  const subject = unique("Angebot gelöscht");
  await addMail("jonas", "jonas", subject);
  await login(page);
  const list = page.getByRole("list", { name: "Posteingang" });
  await list.getByText(subject).click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  // Aus der offenen Mail führt am Handy keine Tab-Leiste, nur das Kürzel (oder ein Link).
  await page.keyboard.press("0");
  await expect(page).toHaveURL(/\/start$/);
  await removeMails("jonas", "jonas", [subject]);
  await page.keyboard.press("1");
  await expect(list).toBeVisible();
  await expect(page).not.toHaveURL(/email=/);
});
