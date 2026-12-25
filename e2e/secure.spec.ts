import { expect, type Page, test } from "@playwright/test";
import { decryptKey, encryptKey, generateKey, readPrivateKey } from "openpgp";
import { address, choose, discardWritten, jmapAs, login, recentMails, unique } from "./helpers";

const PASSPHRASE = "Im Keller steht die Pumpe";

const giveKey = async (page: Page, user: string) => {
  const { privateKey, publicKey } = await generateKey({
    type: "ecc",
    curve: "curve25519Legacy",
    userIDs: [{ name: user, email: address(user) }],
    passphrase: PASSPHRASE,
    format: "armored",
  });
  const recovery = await encryptKey({
    privateKey: await decryptKey({
      privateKey: await readPrivateKey({ armoredKey: privateKey }),
      passphrase: PASSPHRASE,
    }),
    passphrase: "CODECODECODECODE",
  });
  const response = await page.request.put("/api/pgp/me", {
    data: { publicKey, privateKey, recoveryKey: recovery.armor() },
  });
  expect(response.ok()).toBe(true);
};

/** The newest mail of the user's to that address (its id), if there is one yet. */
const newestTo = async (user: string, to: string) => {
  const client = jmapAs(user);
  const session = await client.getSession();
  const accountId = session.primaryAccounts["urn:ietf:params:jmap:mail"]!;
  const mails = await recentMails<{ to: { email: string }[] | null }>(client, accountId, ["to"]);
  const id = mails.find((mail) => mail.to?.some((one) => one.email === to))?.id;
  return { client, accountId, id };
};

/** The link in the mail that went out, from the sender's Sent folder. */
const sentLink = async (user: string, to: string) => {
  const { client, accountId, id } = await newestTo(user, to);
  if (!id) return undefined;
  const { list } = await client.call<{ list: { bodyValues: Record<string, { value: string }> }[] }>(
    "Email/get",
    { accountId, ids: [id], properties: ["textBody", "bodyValues"], fetchTextBodyValues: true },
  );
  return Object.values(list[0]?.bodyValues ?? {})
    .map((part) => part.value)
    .join("\n")
    .match(/https?:\/\/\S+\/s\/\S+#\S+/)?.[0];
};

test.describe("Vertraulich senden", () => {
  test("per Link mit Code: öffnen, falscher Code zählt, antworten, Absender liest die Antwort", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const subject = unique("Lohnabrechnung Oktober");
    const customer = `kunde-${Date.now()}@example.test`;
    await login(page);
    await giveKey(page, "jonas");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(customer);
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(subject);
    await page
      .getByRole("textbox", { name: "Ihre Nachricht …" })
      .fill("Ihre Abrechnung: 2.340 € netto.");
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    // Without a key, the link is a choice of its own (#402).
    await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
    await expect(page.getByRole("status").filter({ hasText: "per Link mit Code" })).toBeVisible();
    // A week is enough here (30 days are the usual).
    const days = page.getByRole("combobox", { name: "Wie lange der Link gilt" });
    await expect(days).toContainText("Link 30 Tage gültig");
    await choose(days, "Link 7 Tage gültig");
    await page.getByRole("button", { name: "Senden", exact: true }).click();

    const codes = page.getByRole("dialog", { name: "Zugangscodes" });
    const code = (await codes.getByRole("status", { name: `Code für ${customer}` }).textContent())!;
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await codes.getByRole("button", { name: "Weitergegeben" }).click();

    let link: string | undefined;
    await expect.poll(async () => (link = await sentLink("jonas", customer))).toBeTruthy();
    // Only encrypted on the server: the amount is in no mail.
    expect(link).not.toContain("2.340");
    const listed = (await (await page.request.get("/api/secure")).json()) as {
      messages: { to: string; createdAt: string; expiresAt: string }[];
    };
    const sent = listed.messages.find((message) => message.to === customer)!;
    const lifetime = Date.parse(sent.expiresAt) - Date.parse(sent.createdAt);
    expect(Math.round(lifetime / 86_400_000)).toBe(7);

    const outside = await (await browser.newContext()).newPage();
    await outside.goto(link!);
    await expect(outside.getByRole("heading", { name: "Vertrauliche Nachricht" })).toBeVisible();
    await outside.getByLabel("Zugangscode").fill("AAAA-AAAA");
    await outside.getByRole("button", { name: "Öffnen" }).click();
    await expect(outside.getByRole("alert")).toHaveText("Der Code stimmt nicht. Noch 4 Versuche.");
    await outside.getByLabel("Zugangscode").fill(code.toLowerCase());
    await outside.getByRole("button", { name: "Öffnen" }).click();
    await expect(outside.getByRole("heading", { name: subject })).toBeVisible();
    await expect(
      outside.frameLocator("iframe[title='Inhalt der Mail']").getByText("2.340 € netto"),
    ).toBeVisible();
    await outside.getByLabel("Ihre Antwort").fill("Danke, passt so.");
    await outside.getByRole("button", { name: "Vertraulich antworten" }).click();
    await expect(outside.getByRole("region", { name: "Antworten" })).toContainText(
      "Danke, passt so.",
    );
    await outside.context().close();

    // The sender: the answer in "Vertraulich gesendet", read with the own key.
    await page.goto("/secure");
    const entry = page.getByRole("link", { name: new RegExp(customer) });
    await expect(entry).toContainText("1 neu");
    await entry.click();
    await page.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await page.getByRole("button", { name: "Entsperren" }).click();
    await expect(page.getByRole("heading", { name: subject })).toBeVisible();
    await expect(page.getByRole("region", { name: "Antworten" })).toContainText("Danke, passt so.");
  });
});

/** A red 60 × 40 PNG, for a picture in the text. */
const RED_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAADwAAAAoCAIAAAAt2Q6oAAAAO0lEQVR42u3OQQkAAAgEsEtz/QMZxhQ+hMECLNO+E2lpaWlpaWlpaWlpaWlpaWlpaWlpaWlpaWlp6UsL/qHXl2FUdv0AAAAASUVORK5CYII=";

test.describe("Vertraulich senden ohne Schlüssel", () => {
  test("fragt, statt still einen Link mit Code zu schicken (#402)", async ({ page }) => {
    const customer = `ohne-schluessel-${Date.now()}@example.test`;
    await login(page);
    await giveKey(page, "jonas");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(customer);
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(unique("Rückfrage"));
    const lock = page.getByRole("button", { name: "Vertraulich senden" });
    await lock.click();
    await expect(
      page.getByRole("status").filter({ hasText: `Für ${customer} ist kein Schlüssel bekannt` }),
    ).toBeVisible();
    // Nothing goes out before a choice, not even as a link.
    await expect(page.getByRole("button", { name: "Senden", exact: true })).toBeDisabled();
    await expect(page.getByRole("combobox", { name: "Wie lange der Link gilt" })).toHaveCount(0);
    // "Ohne Schloss senden" takes the lock off; the mail goes as a normal one.
    await page.getByRole("button", { name: "Ohne Schloss senden" }).click();
    await expect(lock).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: "Senden", exact: true })).toBeEnabled();
    // Switched on again, it asks again; the link explains what happens.
    await lock.click();
    await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "den Code geben Sie selbst weiter" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Senden", exact: true })).toBeEnabled();
    await discardWritten(page);
  });
});

test.describe("Vertraulich senden mit Bild", () => {
  test("ein Bild im Text geht nur verschlüsselt mit, nicht in die Mail mit dem Link", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const subject = unique("Schadensfoto");
    const customer = `kunde-bild-${Date.now()}@example.test`;
    await login(page);
    await giveKey(page, "jonas");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(customer);
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    // Without a key, the link is a choice of its own (#402).
    await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
    await expect(page.getByRole("status").filter({ hasText: "per Link mit Code" })).toBeVisible();
    const body = page.getByRole("textbox", { name: "Ihre Nachricht …" });
    await body.click();
    await page.keyboard.type("Der Schaden:");
    await page.keyboard.press("Enter");
    await page.locator('input[type="file"][accept^="image/png"]').setInputFiles({
      name: "schaden.png",
      mimeType: "image/png",
      buffer: Buffer.from(RED_PNG, "base64"),
    });
    await expect(body.locator('img[alt="schaden.png"]')).toHaveCount(1);
    await page.getByRole("button", { name: "Senden", exact: true }).click();

    // The link went out; the mail that brings it carries no picture of the confidential one.
    const codes = page.getByRole("dialog", { name: "Zugangscodes" });
    await expect(codes.getByRole("status", { name: `Code für ${customer}` })).toBeVisible();
    await codes.getByRole("button", { name: "Weitergegeben" }).click();
    await expect.poll(() => sentLink("jonas", customer)).toBeTruthy();
    const { client, accountId, id } = await newestTo("jonas", customer);
    const { list } = await client.call<{ list: { attachments: unknown[] }[] }>("Email/get", {
      accountId,
      ids: [id!],
      properties: ["attachments", "hasAttachment"],
    });
    // No mail at all would pass "no attachments" too: undefined is not [].
    expect(list[0]?.attachments).toEqual([]);
  });
});

test.describe("Vertraulich senden: Dateien im Browser", () => {
  test("mehrere Dateien auf einmal halten zusammen die Grenze ein", async ({ page }) => {
    test.setTimeout(90_000);
    await login(page);
    await giveKey(page, "jonas");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(`kunde-gross-${Date.now()}@example.test`);
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(unique("Pläne"));
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    // Without a key, the link is a choice of its own (#402).
    await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
    await expect(page.getByRole("status").filter({ hasText: "per Link mit Code" })).toBeVisible();
    // Two files of 15 MB, chosen together: each fits, both together do not (25 MB).
    const big = Buffer.alloc(15 * 1024 * 1024, 1);
    await page.locator('form input[type="file"][multiple]:not([accept])').setInputFiles([
      { name: "plan-eg.pdf", mimeType: "application/pdf", buffer: big },
      { name: "plan-og.pdf", mimeType: "application/pdf", buffer: big },
    ]);
    await expect(page.getByText(/bis zusammen 25 MB mit/)).toBeVisible();
    await expect(page.getByText("plan-eg.pdf")).toBeVisible();
    await expect(page.getByText("plan-og.pdf")).toHaveCount(0);
  });

  test("bei Vertraulich gibt es kein „Als Entwurf speichern“, und nichts meldet Gespeichertes", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const subject = unique("Vertrag Entwurf");
    await login(page);
    await giveKey(page, "jonas");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page
      .getByRole("combobox", { name: "An" })
      .fill(`kunde-entwurf-${Date.now()}@example.test`);
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Der Vertrag, Entwurf 3.");
    await expect(page.getByText(/Entwurf gespeichert um/)).toBeVisible({ timeout: 10_000 });
    // On: the plain draft goes; an encrypted mail is kept nowhere on the server.
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    // Without a key, the link is a choice of its own (#402).
    await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
    await expect(page.getByRole("status").filter({ hasText: "per Link mit Code" })).toBeVisible();
    // Nothing would be saved, so the button is gone (its room goes to sending, #402); nothing
    // says a draft was saved, and the mail stays open.
    await expect(page.getByRole("button", { name: "Als Entwurf speichern" })).toHaveCount(0);
    // The focus goes on in the bar, not at the top of the page and not on "Senden".
    await expect(page.getByRole("button", { name: "Weitere Aktionen" })).toBeFocused();
    // On a phone it is not in the menu either.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Weitere Aktionen" }).click();
    await expect(page.getByRole("menuitemcheckbox", { name: "Vertraulich senden" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Als Entwurf speichern" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("status").filter({ hasText: "Entwurf gespeichert" })).toHaveCount(
      0,
    );
    await expect(page.getByLabel("Betreff")).toHaveValue(subject);
  });
});
