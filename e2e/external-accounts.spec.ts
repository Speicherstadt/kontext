import { expect, type Locator, type Page, test } from "@playwright/test";
import { DEV_PASSWORD } from "../dev/config";
import { assertSetOk } from "../src/jmap/client";
import { startFakeSmtp } from "./fake-smtp";
import {
  addMail,
  address,
  choose,
  inboxSubjects,
  jmapAs,
  login,
  mailboxAccountId,
  mailboxWithRole,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";
import { PORTS } from "./lane";

/**
 * Takes away the signed-in person's other mailboxes, so a failed try leaves nothing that keeps
 * fetching Max's mail into Anna's account for the tests after it.
 */
const removeExternalAccounts = async (page: Page) => {
  const response = await page.request.get("/api/external-accounts");
  if (!response.ok()) return;
  for (const { id } of (await response.json()) as { id: string }[]) {
    await page.request.delete(`/api/external-accounts/${id}`);
  }
};

/**
 * Anna keeps "another mailbox": Max's mailbox over the local Stalwart's IMAP stands in for Gmail
 * (no TLS in the tests), a stand-in SMTP server for Google's submission server.
 */
test("Weiteres Postfach: abrufen, als diese Adresse antworten, ohne Bcc versenden", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const smtp = await startFakeSmtp({ user: address("max"), password: DEV_PASSWORD });
  try {
    // Already in Max's inbox before connecting: stays there (only new mail comes over).
    const before = unique("Vorher im Postfach");
    await addMail("max", "max", before);

    await login(page, "anna");
    await removeExternalAccounts(page);
    await page.goto("/settings?section=accounts");
    await page.getByRole("button", { name: "Postfach hinzufügen" }).click();
    const dialog = page.getByRole("dialog", { name: "Postfach hinzufügen" });
    // The select's name includes the chosen option ("AnbieterGmail / Google"), and "Anbieter"
    // alone also matches the checkbox about the provider's inbox.
    await choose(dialog.getByRole("combobox", { name: /^Anbieter/ }), "Anderer Server");
    const servers = dialog.getByLabel("Port", { exact: true });
    await dialog.getByLabel("Posteingang (IMAP)", { exact: true }).fill("127.0.0.1");
    await servers.nth(0).fill(String(PORTS.imap));
    await dialog.getByLabel("Postausgang (SMTP)", { exact: true }).fill("127.0.0.1");
    await servers.nth(1).fill(String(smtp.port));
    await dialog.getByLabel("E-Mail-Adresse", { exact: true }).fill(address("max"));
    await dialog.getByLabel("Passwort", { exact: true }).fill("falsch-falsch-falsch");
    await dialog.getByRole("button", { name: "Prüfen und verbinden" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Anmeldung abgelehnt");
    await dialog.getByLabel("Passwort", { exact: true }).fill(DEV_PASSWORD);
    await dialog.getByLabel("Absendername", { exact: true }).fill("Anna (privat)");
    await dialog.getByRole("button", { name: "Prüfen und verbinden" }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
    const row = page.getByRole("listitem", { name: address("max") });
    await expect(row).toContainText("Abruf alle 2 Minuten", { timeout: 20_000 });

    // A new mail at the provider comes over on "Jetzt abrufen".
    const fresh = unique("Neu beim Anbieter");
    await addMail("max", "max", fresh);
    await row.getByRole("button", { name: "Jetzt abrufen" }).click();
    await expect.poll(() => inboxSubjects("anna"), { timeout: 20_000 }).toContain(fresh);
    expect(await inboxSubjects("anna")).not.toContain(before);

    // The answer goes out from the address the mail went to, through its server, without Bcc.
    await page.goto("/mail");
    await page.getByRole("list", { name: "Posteingang" }).getByText(fresh).click();
    await page.getByRole("link", { name: "Antworten" }).first().click();
    const sender = page.getByLabel("Von", { exact: true });
    await expect(sender).toContainText("Anna (privat)");
    await expect(sender).toContainText(address("max"));
    const replyUrl = page.url();
    await page.getByRole("button", { name: "Cc / Bcc" }).click();
    const bcc = page.getByRole("combobox", { name: "Bcc" });
    await bcc.fill("geheim@example.test");
    await bcc.press("Enter");
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
    await page.keyboard.type("Passt so.");
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Mail gesendet");

    await expect.poll(() => smtp.received.length, { timeout: 15_000 }).toBe(1);
    const [sent] = smtp.received;
    expect(sent!.from).toBe(address("max"));
    expect(sent!.to).toEqual(["erika@example.test", "geheim@example.test"]);
    expect(sent!.raw).toContain(`Re: ${fresh}`);
    expect(sent!.raw).not.toMatch(/^bcc:/im);

    await page.getByRole("link", { name: "Gesendet", exact: true }).click();
    await expect(
      page.getByRole("list", { name: "Gesendet" }).getByText(`Re: ${fresh}`),
    ).toBeVisible();

    // Opened straight from a link while the other mailboxes answer late: still that address.
    await page.route("**/api/external-accounts", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto(replyUrl);
    await expect(sender).toContainText(`Anna (privat)${address("max")}`);
    await page.unroute("**/api/external-accounts");

    // Removing it ends fetching and sending as that address.
    await page.goto("/settings?section=accounts");
    await row.getByRole("button", { name: "Entfernen" }).click();
    await row.getByRole("button", { name: "Ja, weiter" }).click();
    await expect(row).toBeHidden();
  } finally {
    await removeExternalAccounts(page).catch(() => undefined);
    await smtp.close();
  }
});

/** Connects Max's mailbox to the signed-in person's account, as the form does (#569). */
const connectMax = async (page: Page, smtpPort: number) => {
  const response = await page.request.post("/api/external-accounts", {
    data: {
      provider: "other",
      email: address("max"),
      password: DEV_PASSWORD,
      imapHost: "127.0.0.1",
      imapPort: PORTS.imap,
      smtpHost: "127.0.0.1",
      smtpPort,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
};

/**
 * "Jetzt abrufen" in the list's head: only with another mailbox, and a new mail at the provider is
 * in the list without a detour through the settings (#569). `check` prüft weiter, solange die neue
 * Mail ungelesen in der Liste steht.
 */
const fetchFromList = async (page: Page, user: string, check?: () => Promise<void>) => {
  const smtp = await startFakeSmtp({ user: address("max"), password: DEV_PASSWORD });
  try {
    await login(page, user);
    await removeExternalAccounts(page);
    await page.goto("/mail");
    const inbox = page.getByRole("list", { name: "Posteingang" });
    await expect(inbox).toBeVisible();
    const fetchNow = page.getByRole("button", { name: "Jetzt abrufen" });
    await expect(fetchNow).toHaveCount(0);

    await connectMax(page, smtp.port);
    await page.reload();
    await expect(fetchNow).toBeVisible();
    const fresh = unique("Neu beim Anbieter, aus der Liste");
    await addMail("max", "max", fresh);
    try {
      await fetchNow.click();
      await expect(inbox.getByText(fresh)).toBeVisible({ timeout: 20_000 });
      await check?.();
    } finally {
      // Out of the inbox again: the lists of the tests after it show only their first rows.
      const client = jmapAs(user);
      const accountId = await personalAccountId(user);
      const ids = (await mailsWithSubject(client, accountId, [fresh], [])).map((mail) => mail.id);
      if (ids.length) await client.call("Email/set", { accountId, destroy: ids });
    }
    return fetchNow;
  } finally {
    await smtp.close();
  }
};

/**
 * Mit allen Knöpfen im Kopf steht „Posteingang“ bei 390 px ungekürzt da; die Ungelesenen bleiben als
 * Zahl am Titel zu sehen, vorgelesen wird „3 ungelesen“ (#598).
 */
const titleFits = async (page: Page) => {
  const head = page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });
  const title = head.getByRole("heading", { name: "Posteingang" });
  await expect(head.getByRole("button", { name: "Auswählen" })).toBeVisible();
  const cut = () => title.evaluate((h1) => h1.scrollWidth - h1.clientWidth);
  expect(await cut()).toBeLessThanOrEqual(0);
  const spoken = head.getByText(/^\d+ ungelesen$/);
  const count = Number.parseInt((await spoken.textContent()) ?? "", 10);
  const badge = head.getByText(count > 99 ? "99+" : String(count), { exact: true });
  await expect(badge).toBeVisible();
  // Am Titel, nicht am Abrufen: „4 ⟳“ läse sich wie „4 abzurufen“.
  const [end, start] = await Promise.all([
    title.evaluate((h1) => h1.getBoundingClientRect().right),
    badge.evaluate((element) => element.getBoundingClientRect().left),
  ]);
  expect(start - end).toBeLessThanOrEqual(8);
  // Auch neben der breitesten Zahl.
  await badge.evaluate((element) => {
    element.textContent = "99+";
  });
  expect(await cut()).toBeLessThanOrEqual(0);
};

test.describe("Jetzt abrufen in der Mail-Liste", () => {
  test.afterEach(async ({ page }) => removeExternalAccounts(page).catch(() => undefined));

  test("holt die weiteren Postfächer ab und nennt den letzten Abruf", async ({ page }) => {
    test.setTimeout(60_000);
    // Jonas, who also has info@: "Alle Posteingänge" offers it too.
    const fetchNow = await fetchFromList(page, "jonas");
    // A disabled control shows no hint, and the pointer must come anew after the click.
    await expect(fetchNow).toBeEnabled();
    await page.mouse.move(0, 0);
    await fetchNow.hover();
    await expect(page.getByRole("tooltip")).toContainText("Zuletzt abgerufen:");
    await page.getByRole("link", { name: /Alle Posteingänge/ }).click();
    await expect(page.getByRole("list", { name: "Alle Posteingänge" })).toBeVisible();
    await expect(fetchNow).toBeVisible();
    // Only the combined inbox: not in the other combined folders.
    await page.getByRole("link", { name: /Alle Gesendet/ }).click();
    await expect(page.getByRole("heading", { name: "Alle Gesendet" })).toBeVisible();
    await expect(fetchNow).toHaveCount(0);
    // Not in a folder no mailbox fetches into, nor in info@'s inbox.
    await page.getByRole("link", { name: "Gesendet", exact: true }).first().click();
    await expect(page.getByRole("heading", { name: "Gesendet" })).toBeVisible();
    await expect(fetchNow).toHaveCount(0);
    // info@ is shared: nothing of one's own mailboxes lands there.
    const info = await mailboxAccountId("jonas", "info");
    await page.goto(`/mail/${info}/${await mailboxWithRole(jmapAs("jonas"), info, "inbox")}`);
    await expect(page.getByRole("list", { name: "Posteingang" })).toBeVisible();
    await expect(fetchNow).toHaveCount(0);
  });

  test("auch am Handy im Kopf der Liste, neben dem ganzen Titel @phone", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await fetchFromList(page, "anna", () => titleFits(page));
  });
});

test.describe("Jetzt abrufen im dunklen Design @phone", () => {
  test.use({ colorScheme: "dark" });
  test.afterEach(async ({ page }) => removeExternalAccounts(page).catch(() => undefined));

  test("ist auch dunkel bedienbar, neben dem ganzen Titel", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await fetchFromList(page, "anna", () => titleFits(page));
  });
});

/** Eine Mail beim Anbieter von Max, die ihn per Bcc erreichte: Nur Delivered-To nennt ihn. */
const addBccMail = async (subject: string) => {
  const client = jmapAs("max");
  const accountId = await personalAccountId("max");
  const inbox = await mailboxWithRole(client, accountId, "inbox");
  const result = await client.call("Email/set", {
    accountId,
    create: {
      m: {
        mailboxIds: { [inbox]: true },
        from: [{ name: "Verband", email: "rundschreiben@verband.test" }],
        to: [{ name: null, email: "mitglieder@verband.test" }],
        "header:Delivered-To:asText": ` ${address("max")}`,
        subject,
        receivedAt: new Date().toISOString(),
        bodyValues: { b: { value: "Ein Rundschreiben an alle Mitglieder." } },
        textBody: [{ partId: "b", type: "text/plain" }],
      },
    },
  });
  assertSetOk(result, "Email/set");
};

/** Nimmt die Mails des Tests wieder heraus: Die Listen danach zeigen nur ihre ersten Zeilen. */
const removeMails = async (user: string, subjects: string[]) => {
  const client = jmapAs(user);
  const accountId = await personalAccountId(user);
  const ids = (await mailsWithSubject(client, accountId, subjects, [])).map((mail) => mail.id);
  if (ids.length) await client.call("Email/set", { accountId, destroy: ids });
};

/** Die Zeile einer Mail mit der Adresse von Max als Abzeichen, wie ein Screenreader sie liest. */
const badged = (where: Locator | Page, subject: string) =>
  where
    .getByRole("link", { name: new RegExp(`Ging an ${address("max").replaceAll(".", "\\.")}`) })
    .filter({ hasText: subject });

/**
 * Anna holt das Postfach von Max ab: Eine Mail an seine Adresse und eine per Bcc tragen sie als
 * Abzeichen im Posteingang, in „Alle Posteingänge“, in der Suche und in der offenen Mail (#570).
 * `check` prüft weiter, solange die Mails da sind.
 */
const badgesOfFetched = async (page: Page, check?: (toMax: string) => Promise<void>) => {
  test.setTimeout(90_000);
  const smtp = await startFakeSmtp({ user: address("max"), password: DEV_PASSWORD });
  const toMax = unique("An Max' Adresse");
  const byBcc = unique("Per Bcc an Max");
  try {
    await login(page, "anna");
    await removeExternalAccounts(page);
    await connectMax(page, smtp.port);
    // Von jemandem ohne frühere Mails: Die Zeile trägt auch „Erster Kontakt“ und ist voll.
    const sender = { name: "Erika Test", email: `erika.${Date.now()}@example.test` };
    await addMail("max", "max", toMax, sender, undefined, true);
    await addBccMail(byBcc);
    await page.goto("/mail");
    await page.getByRole("button", { name: "Jetzt abrufen" }).click();
    const inbox = page.getByRole("list", { name: "Posteingang" });
    await expect(badged(inbox, toMax)).toBeVisible({ timeout: 20_000 });
    await expect(badged(inbox, byBcc)).toBeVisible({ timeout: 20_000 });

    await page.goto("/mail/all/inbox");
    const all = page.getByRole("list", { name: "Alle Posteingänge" });
    await expect(badged(all, toMax)).toBeVisible();
    await expect(badged(all, byBcc)).toBeVisible();

    // Stalwart nimmt neue Mails im Hintergrund in den Index auf (e2e/attachment-search.spec.ts).
    await expect(async () => {
      await page.goto(`/mail/all/search?q=${encodeURIComponent(toMax)}`);
      await expect(badged(page, toMax)).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 30_000 });

    await badged(page, toMax).click();
    await expect(page.getByRole("heading", { name: toMax })).toBeVisible();
    await expect(page.locator("article").getByText(`Ging an ${address("max")}`)).toHaveCount(1);
    await check?.(toMax);
  } finally {
    await removeExternalAccounts(page).catch(() => undefined);
    await removeMails("anna", [toMax, byBcc]).catch(() => undefined);
    await removeMails("max", [toMax, byBcc]).catch(() => undefined);
    await smtp.close();
  }
};

test.describe("Adresse des weiteren Postfachs als Abzeichen (#570)", () => {
  test("in Liste, Alle Posteingänge, Suche und Mail; gekürzt, ohne Vorschau und Datum zu verdrängen", async ({
    page,
  }) => {
    await badgesOfFetched(page, async (toMax) => {
      // Eine volle Zeile (#562): Das Abzeichen weicht, Vorschau und Datum bleiben.
      await page.goto("/mail");
      const row = badged(page.getByRole("list", { name: "Posteingang" }), toMax);
      await expect(row).toContainText("Erster Kontakt");
      const domain = row.getByText("@weber-haustechnik.test", { exact: true });
      // Gekürzt, nicht ganz: Die Zeile hat nicht genug Platz.
      const parts = domain.locator("..");
      expect(
        await parts.evaluate((both) =>
          [...both.children].some((part) => part.scrollWidth > part.clientWidth),
        ),
      ).toBe(true);
      const box = (locator: Locator) => locator.boundingBox().then((found) => found!);
      const [line, badge, preview, date] = await Promise.all([
        box(row),
        box(row.getByText(`Ging an ${address("max")}`).locator("..")),
        box(row.getByText("Eine Mail nur für diesen Test.")),
        box(row.getByText(/^\d\d:\d\d$/)),
      ]);
      expect(preview.width).toBeGreaterThanOrEqual(30);
      expect(badge.x + badge.width).toBeLessThanOrEqual(preview.x);
      expect(preview.x + preview.width).toBeLessThanOrEqual(line.x + line.width);
      expect(date.x + date.width).toBeLessThanOrEqual(line.x + line.width);
    });
  });

  test("auch am Handy @phone", async ({ page }) => {
    await badgesOfFetched(page);
  });
});
