import { expect, type Page, test } from "@playwright/test";
import { DEV_DOMAIN } from "../dev/config";
import { autosaveDue } from "./autosave";
import {
  address,
  inboxSubjects,
  jmapAs,
  login,
  mailboxWithRole,
  mailsWithSubject,
  personalAccountId,
  rawInboxMail,
  unique,
} from "./helpers";
import { giveKey, PASSPHRASE } from "./pgp-key";

const STAND_IN = "Vertrauliche Nachricht";

/** What a page uploads to Stalwart, as text: a file of an encrypted mail must not be in it. */
const recordUploads = (page: Page) => {
  const bodies: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/upload/")) bodies.push(request.postDataBuffer()?.toString() ?? "");
  });
  return bodies;
};

test.describe("Verschlüsselung: PGP in Mails", () => {
  test("verschlüsselt senden, unterwegs unlesbar, beim Empfänger entschlüsselt und geprüft", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const subject = unique("Befund Wärmepumpe");
    await login(page, "anna");
    const max = await (await browser.newContext()).newPage();
    await login(max, "max");
    const annaKey = await giveKey(page, "anna");
    const maxKey = await giveKey(max, "max");
    await page.request.put("/api/pgp/keys", { data: { publicKey: maxKey, source: "import" } });
    await max.request.put("/api/pgp/keys", { data: { publicKey: annaKey, source: "import" } });

    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(address("max"));
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(subject);
    await page
      .getByRole("textbox", { name: "Ihre Nachricht …" })
      .fill("Messwerte: 42 Grad, alles vertraulich.");
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Verschlüsselt und unterschrieben" }),
    ).toBeVisible();
    // The file stays in the browser until it is encrypted with the mail.
    const uploads = recordUploads(page);
    await page.locator('form input[type="file"][multiple]:not([accept])').setInputFiles({
      name: "messung.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("Grad;42\n"),
    });
    await expect(page.getByText("messung.csv")).toBeVisible();
    const before = (await inboxSubjects("max")).filter((s) => s === STAND_IN).length;
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    const unlock = page.getByRole("dialog", { name: "Entsperren" });
    await unlock.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await unlock.getByRole("button", { name: "Entsperren" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    expect(uploads.length).toBeGreaterThan(0);
    expect(uploads.filter((body) => body.includes("Grad;42"))).toEqual([]);
    // The subject went inside; outside it says "Vertrauliche Nachricht" (Protected Headers).
    await expect
      .poll(async () => (await inboxSubjects("max")).filter((s) => s === STAND_IN).length)
      .toBe(before + 1);
    expect(await inboxSubjects("max")).not.toContain(subject);

    // On the server only the encrypted text: the words are not in the mail.
    const raw = await rawInboxMail("max", STAND_IN);
    expect(raw).not.toContain("Messwerte");
    expect(raw).not.toContain(subject);

    await max.goto("/mail");
    const row = max
      .getByRole("list", { name: "Posteingang" })
      .getByRole("link", { name: new RegExp(STAND_IN) })
      .first();
    await expect(row).toContainText("Verschlüsselt");
    await row.click();
    const list = max.getByRole("list", { name: "Posteingang" });
    await expect(
      max.getByRole("article").getByText("Verschlüsselt", { exact: true }),
    ).toBeVisible();
    await max.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await max.getByRole("button", { name: "Entsperren" }).click();
    await expect(
      max.frameLocator("iframe[title='Inhalt der Mail']").getByText("Messwerte: 42 Grad"),
    ).toBeVisible();
    await expect(max.getByText(`Unterschrieben von anna@${DEV_DOMAIN} – geprüft`)).toBeVisible();
    // Opened, the real subject shows in the mail and in the list.
    await expect(max.getByRole("heading", { name: subject })).toBeVisible();
    await expect(list).toContainText(subject);
    // The list shows the opened text instead of cipher text.
    await expect(list).toContainText("Messwerte: 42 Grad");
    // The answer goes encrypted too, quoting the opened text, never the cipher text.
    await max.getByRole("link", { name: "Antworten" }).first().click();
    await expect(max.getByRole("button", { name: "Vertraulich senden" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const editor = max.getByRole("textbox", { name: "Ihre Nachricht …" });
    await expect(editor).toContainText("Messwerte: 42 Grad");
    await expect(editor).not.toContainText("BEGIN PGP");
    await expect(max.getByRole("textbox", { name: "Betreff" })).toHaveValue(`Re: ${subject}`);
    await max.getByRole("button", { name: "Verwerfen" }).click();
    // Forwarding takes the opened content and its file, not the encrypted parts; the file stays
    // in the browser, as the forward goes encrypted too.
    const forwarded = recordUploads(max);
    // In den Rahmen der Mail kommt die Uhr nicht, während er lädt.
    await expect(
      max.frameLocator("iframe[title='Inhalt der Mail']").getByText("Messwerte: 42 Grad"),
    ).toBeVisible();
    await max.clock.install();
    await max.getByRole("link", { name: "Weiterleiten" }).first().click();
    await expect(editor).toContainText("Messwerte: 42 Grad");
    await expect(max.getByText("messung.csv")).toBeVisible();
    await autosaveDue(max);
    expect(forwarded.filter((body) => body.includes("Grad;42"))).toEqual([]);
    await expect(max.getByText("encrypted.asc")).toHaveCount(0);
    await max.context().close();
  });

  test("an die eigene Adresse: kommt verschlüsselt im Posteingang an (#616)", async ({ page }) => {
    test.setTimeout(90_000);
    const subject = unique("Notiz an mich");
    await login(page, "sandra");
    await giveKey(page, "sandra");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(address("sandra"));
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Zählerstand: 4711.");
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Verschlüsselt und unterschrieben" }),
    ).toBeVisible();
    const before = (await inboxSubjects("sandra")).filter((s) => s === STAND_IN).length;
    const client = jmapAs("sandra");
    const accountId = await personalAccountId("sandra");
    const sent = await mailboxWithRole(client, accountId, "sent");
    const inSent = async () =>
      (await mailsWithSubject(client, accountId, [STAND_IN], [], { inMailbox: sent })).length;
    const sentBefore = await inSent();
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    const unlock = page.getByRole("dialog", { name: "Entsperren" });
    await unlock.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await unlock.getByRole("button", { name: "Entsperren" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    await expect
      .poll(async () => (await inboxSubjects("sandra")).filter((s) => s === STAND_IN).length)
      .toBe(before + 1);
    await expect.poll(inSent).toBe(sentBefore + 1);
    const raw = await rawInboxMail("sandra", STAND_IN);
    expect(raw).not.toContain("Zählerstand");

    await page.goto("/mail");
    await page
      .getByRole("list", { name: "Posteingang" })
      .getByRole("link", { name: new RegExp(STAND_IN) })
      .first()
      .click();
    // Unlocked for sending, the key may still be open; else it is asked for here.
    const passphrase = page.getByLabel("Passphrase Ihres Schlüssels");
    const heading = page.getByRole("heading", { name: subject });
    await expect(passphrase.or(heading)).toBeVisible();
    if (await passphrase.isVisible()) {
      await passphrase.fill(PASSPHRASE);
      await page.getByRole("button", { name: "Entsperren" }).click();
    }
    await expect(heading).toBeVisible();
    await expect(
      page.frameLocator("iframe[title='Inhalt der Mail']").getByText("Zählerstand: 4711."),
    ).toBeVisible();
  });

  test("ohne Schlüssel des Empfängers geht es per Link", async ({ page }) => {
    await login(page, "sandra");
    await giveKey(page, "sandra");
    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill("niemand@example.test");
    await page.keyboard.press(",");
    await page.getByRole("button", { name: "Vertraulich senden" }).click();
    // Without a key, the link is a choice of its own (#402).
    await page.getByRole("button", { name: "Per Link mit Code senden" }).click();
    await expect(page.getByRole("status").filter({ hasText: "per Link mit Code" })).toBeVisible();
  });

  test("nur unterschreiben mit PGP: lesbar, beim Empfänger geprüft", async ({ page, browser }) => {
    test.setTimeout(90_000);
    const subject = unique("Rechnung unterschrieben");
    await login(page, "anna");
    const annaKey = await giveKey(page, "anna");
    await page.request.delete("/api/smime/me");
    const max = await (await browser.newContext()).newPage();
    await login(max, "max");
    await max.request.put("/api/pgp/keys", { data: { publicKey: annaKey, source: "import" } });

    await page.goto("/mail");
    await page.getByRole("link", { name: "Neue Mail" }).first().click();
    await page.getByRole("combobox", { name: "An" }).fill(address("max"));
    await page.keyboard.press(",");
    await page.getByLabel("Betreff").fill(subject);
    await page.getByRole("textbox", { name: "Ihre Nachricht …" }).fill("Betrag: 980 Euro.");
    await page.getByRole("button", { name: "Unterschreiben" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Unterschrieben mit Ihrem PGP-Schlüssel" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Senden", exact: true }).click();
    const unlock = page.getByRole("dialog", { name: "Entsperren" });
    await unlock.getByLabel("Passphrase Ihres Schlüssels").fill(PASSPHRASE);
    await unlock.getByRole("button", { name: "Entsperren" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
    await expect.poll(() => inboxSubjects("max")).toContain(subject);

    await max.goto("/mail");
    await max
      .getByRole("list", { name: "Posteingang" })
      .getByRole("link", { name: new RegExp(subject) })
      .click();
    await expect(
      max.frameLocator("iframe[title='Inhalt der Mail']").getByText("Betrag: 980 Euro."),
    ).toBeVisible();
    await expect(max.getByText(`Unterschrieben von anna@${DEV_DOMAIN} – geprüft`)).toBeVisible();
    await max.context().close();
  });
});
