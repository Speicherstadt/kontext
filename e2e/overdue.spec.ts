/**
 * An zu lange offene Mails erinnern (#410), am echten Stalwart und mit einem Ersatz für den
 * Push-Dienst. Ein eigenes Postfach je Lauf: Es hat keine Mails anderer Tests, und bis wohin
 * erinnert ist, merkt sich der Server je Postfach.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";
import { browserKeys, decryptPayload } from "../server/push/receive";
import { assertSetOk } from "../src/jmap/client";
import { withAssignment } from "../src/lib/assignment";
import { withNote } from "../src/lib/mail-notes";
import { overdueBefore } from "../src/lib/open-deadline";
import { deleteAccount, stamp } from "./company-helpers";
import { fakePushService } from "./fake-push";
import { address, choose, jmapAs, login, loginAt, personalAccountId } from "./helpers";
import { openMailbox } from "./sidebar";

const HOUR = 3_600_000;
const row = (page: Page, subject: string) =>
  page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("listitem")
    .filter({ hasText: subject });

/** Eine Mail im Posteingang des Postfachs, die zu dieser Zeit kam. */
const arrived = async (accountId: string, subject: string, at: Date, more: object = {}) => {
  const client = jmapAs("jonas");
  const { ids } = await client.call<{ ids: string[] }>("Mailbox/query", {
    accountId,
    filter: { role: "inbox" },
  });
  const using = ["core", "mail", "metadata"].map((name) => `urn:ietf:params:jmap:${name}`);
  const mail = {
    mailboxIds: { [ids[0]!]: true },
    keywords: { $seen: true },
    // Eine Adresse hier im Haus: Jonas antwortet ihr.
    from: [{ name: "Petra Keller", email: address("max") }],
    to: [{ name: null, email: "info@example.test" }],
    subject,
    receivedAt: at.toISOString(),
    bodyValues: { b: { value: "Wann kommen Sie?" } },
    textBody: [{ partId: "b", type: "text/plain" }],
    ...more,
  };
  const result = await client.call<{ created?: Record<string, { id: string }> }>(
    "Email/set",
    { accountId, create: { m: mail } },
    using,
  );
  assertSetOk(result, "Email/set");
  return result.created!.m!.id;
};

/** Angemeldet und mit einem Gerät, das Benachrichtigungen bekommt. */
const withPush = async (
  page: Page,
  user: string,
  service: Awaited<ReturnType<typeof fakePushService>>,
) => {
  const keys = await browserKeys();
  await login(page, user);
  const path = `/${user}-${stamp()}`;
  const data = {
    endpoint: `${service.url}${path}`,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  };
  expect((await page.request.post("/api/push/subscriptions", { data })).status()).toBe(201);
  /** Was über dieses Postfach ankam: Andere Tests lösen eigene Meldungen aus. */
  return async (local: string) => {
    const all = await Promise.all(
      service.received
        .filter((push) => push.path === path)
        .map(async (push) => JSON.parse(await decryptPayload(new Uint8Array(push.body), keys))),
    );
    return all.filter(({ body }) => body.includes(address(local))).map(({ title }) => title);
  };
};

const colleague = async (browser: Browser) => (await browser.newContext()).newPage();

test("erinnert je Mail und Person einmal, nach dem Einschalten gesammelt, und zeigt es in der Liste", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const service = await fakePushService();
  const local = `frist-${stamp()}`;
  const annaPage = await colleague(browser);
  const jonas = await withPush(page, "jonas", service);
  const anna = await withPush(annaPage, "anna", service);
  const annaId = await personalAccountId("anna");
  const created = await page.request.post("/api/company/mailboxes", {
    data: {
      email: address(local),
      description: "Frist",
      memberIds: [await personalAccountId("jonas"), annaId],
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  try {
    const longAgo = new Date(Date.now() - 30 * 24 * HOUR);
    await arrived(id, "Angebot Wärmepumpe", longAgo);
    await arrived(id, "Termin Wartung", new Date(longAgo.getTime() + HOUR));
    await arrived(
      id,
      "Rückfrage Rechnung",
      longAgo,
      withAssignment({}, { assignee: annaId, done: false }),
    );
    await arrived(id, "Newsletter Bad", longAgo, {
      "header:List-Id:asText": "<news.example.test>",
    });
    // Erst mit einer Frist von drei Tagen überfällig, mit fünf noch nicht.
    await arrived(id, "Heizung tropft", new Date(overdueBefore(new Date(), 3).getTime() - HOUR));
    await arrived(id, "Gerade gekommen", new Date());

    // Zuerst ist nichts eingestellt: kein Zeichen, keine Meldung.
    await page.goto("/mail");
    await openMailbox(page, local);
    await expect(row(page, "Angebot Wärmepumpe")).toBeVisible();
    await expect(page.getByText(/Seit mehr als .* offen/)).toHaveCount(0);

    await page.goto("/settings?section=mailboxes");
    await page.getByRole("button", { name: new RegExp(`^${local}@`) }).click();
    const dialog = page.getByRole("dialog", { name: "Postfach bearbeiten" });
    await choose(dialog.getByLabel("An offene Mails erinnern"), "Nach mehr als 5 Arbeitstagen");
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => jonas(local), { timeout: 20_000 }).toEqual(["2 Mails noch offen"]);
    await expect.poll(() => anna(local)).toEqual(["3 Mails noch offen"]);

    // Eine kürzere Frist bringt nur, was jetzt dazukommt.
    const shorter = { data: { openDeadline: 3 } };
    expect((await page.request.patch(`/api/company/mailboxes/${id}`, shorter)).ok()).toBe(true);
    const single = "Noch offen: Petra Keller";
    await expect
      .poll(() => jonas(local), { timeout: 20_000 })
      .toEqual(["2 Mails noch offen", single]);
    // Einige Durchgänge später ist nichts doppelt.
    await page.waitForTimeout(2000);
    expect(await jonas(local)).toHaveLength(2);
    expect(await anna(local)).toEqual(["3 Mails noch offen", single]);

    // „Offen“, das Älteste zuerst: Oben steht, was am längsten wartet, mit seinem Zeichen.
    await page.goto(`/mail/${id}/inbox?assigned=open`);
    await page.getByRole("button", { name: /^Sortierung:/ }).click();
    await page.getByRole("menuitemradio", { name: "Älteste zuerst" }).click();
    await page.keyboard.press("Escape");
    const mark = "Seit mehr als 3 Arbeitstagen offen";
    const lines = page.getByRole("list", { name: "Posteingang" }).getByRole("listitem");
    await expect(lines.last()).toContainText("Gerade gekommen");
    await expect(lines.nth(4)).toContainText("Heizung tropft");
    for (const subject of ["Angebot Wärmepumpe", "Rückfrage Rechnung", "Heizung tropft"])
      await expect(row(page, subject)).toContainText(mark);
    for (const subject of ["Newsletter Bad", "Gerade gekommen"])
      await expect(row(page, subject)).not.toContainText(mark);

    // „Erledigt“ nimmt das Zeichen weg.
    await page.goto(`/mail/${id}/inbox`);
    await row(page, "Angebot Wärmepumpe").getByRole("link").click();
    const note = page.getByRole("paragraph").filter({ hasText: mark });
    await expect(note).toBeVisible();
    await page.getByRole("button", { name: "Zuweisen", exact: true }).first().click();
    await page.getByRole("menuitemcheckbox", { name: "Erledigt" }).click();
    await page.keyboard.press("Escape");
    await expect(note).toHaveCount(0);
    await expect(row(page, "Angebot Wärmepumpe")).not.toContainText(mark);

    // Eine Antwort auch.
    await row(page, "Termin Wartung").getByRole("link").click();
    await expect(note).toBeVisible();
    await page
      .getByRole("link", { name: /Antworten an/ })
      .last()
      .click();
    const form = page.getByRole("form", { name: "Neue Mail" });
    await form.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Am Freitag um neun.");
    await form.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(row(page, "Termin Wartung")).not.toContainText(mark, { timeout: 20_000 });
  } finally {
    // Stalwart löscht ein Postfach erst ohne Mitglieder. Bliebe die Frist, suchte jeder weitere
    // Durchgang des Servers nach ihm.
    await page.request.patch(`/api/company/mailboxes/${id}`, {
      data: { memberIds: [], openDeadline: 0 },
    });
    await deleteAccount(id);
    await annaPage.context().close();
    service.close();
  }
});

test("am Handy, auch bei 320 px: Sanduhr neben allen anderen Marken und Satz über der Mail @phone", async ({
  page,
}) => {
  const local = `handy-${stamp()}`;
  await login(page, "jonas");
  const [jonas, anna] = [await personalAccountId("jonas"), await personalAccountId("anna")];
  const data = { email: address(local), memberIds: [jonas, anna], openDeadline: 2 };
  const created = await page.request.post("/api/company/mailboxes", { data });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  try {
    const subject = "Angebot Wärmepumpe mit Speicher";
    const at = new Date(Date.now() - 30 * 24 * HOUR);
    const text = "Kulanz zugesagt";
    const noted = withNote({}, "n1", { id: "n1", by: anna, at: at.toISOString(), text });
    const mailId = await arrived(id, subject, at, {
      ...withAssignment(noted, { assignee: anna, done: false }),
      keywords: { $seen: true, "wartet-auf-antwort": true },
    });
    // Anna hat sie gerade offen.
    const annaPage = await colleague(page.context().browser()!);
    await loginAt(annaPage, `/mail/${id}/inbox?email=${mailId}`, "anna");

    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`/mail/${id}/inbox`);
    const line = row(page, subject);
    const marks = ["liest das auch", "Seit mehr als 2 Arbeitstagen offen", "Interne Notiz"];
    for (const mark of marks) await expect(line).toContainText(mark, { timeout: 15_000 });
    const lineBox = (await line.boundingBox())!;
    for (const mark of marks) {
      const icon = line.getByText(mark).locator("..").locator("svg");
      const box = (await icon.boundingBox())!;
      expect(box.width).toBe(12);
      expect(box.x + box.width).toBeLessThanOrEqual(lineBox.x + lineBox.width);
    }
    await expect(line.getByText("Anna", { exact: true })).toBeInViewport({ ratio: 1 });

    await line.getByRole("link").click();
    await expect(page.getByRole("paragraph").filter({ hasText: marks[1] })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await annaPage.context().close();
  } finally {
    await page.request.patch(`/api/company/mailboxes/${id}`, {
      data: { memberIds: [], openDeadline: 0 },
    });
    await deleteAccount(id);
  }
});
