import { expect, type Page, test } from "@playwright/test";
import { address, jmapAs, login, mailboxAccountId, unique } from "./helpers";
import { RISKY_BODY, RISKY_CONTENT_TYPE, RISKY_EXE } from "./risky-mail";

/**
 * Vertrauenswürdige Domains (#448): a real outside domain that only resembles the own one. The
 * mail is put into the inbox as it is, with an Authentication-Results on top that says DMARC
 * passed: the local Stalwart cannot confirm a made-up domain, and the app reads only the topmost
 * header (src/lib/sender-check.ts). Each run has its own domain, so the list at the server, which
 * every test shares, holds nothing another test could see.
 */

const results = (domain: string, dmarc: "pass" | "fail") =>
  `Authentication-Results: mx.weber-haustechnik.test; dkim=${dmarc} header.d=${domain}; spf=${dmarc} smtp.mailfrom=info@${domain}; dmarc=${dmarc} header.from=${domain}`;

/** A mail from `info@<domain>` with a risky attachment and a Reply-To elsewhere. */
const importMail = async (user: string, domain: string, dmarc: "pass" | "fail") => {
  const subject = unique("Angebot Agentur");
  const client = jmapAs(user);
  const accountId = await mailboxAccountId(user, user);
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const inbox = list.find((box) => box.role === "inbox")!.id;
  const raw = [
    results(domain, dmarc),
    `From: Agentur <info@${domain}>`,
    `Reply-To: <angebote@agentur-post.test>`,
    `To: <${address(user)}>`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: ${RISKY_CONTENT_TYPE}`,
    "",
    RISKY_BODY,
  ].join("\r\n");
  const { blobId } = await client.upload(accountId, raw, "message/rfc822");
  await client.call("Email/import", {
    accountId,
    emails: { m: { blobId, mailboxIds: { [inbox]: true }, receivedAt: new Date().toISOString() } },
  });
  return subject;
};

/** The list at the server without `domain` again, through the app's own call (cookie, origin). */
const untrust = (page: Page, domain: string) =>
  page.evaluate(async (domain) => {
    const hint = (await (await fetch("/api/company/external-hint")).json()) as {
      trusted: string[];
    };
    await fetch("/api/company/external-hint/trusted", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ domains: hint.trusted.filter((other) => other !== domain) }),
    });
  }, domain);

const line = (page: Page, subject: string) =>
  page.getByRole("list", { name: "Posteingang" }).getByRole("link").filter({ hasText: subject });

const open = async (page: Page, subject: string) => {
  await line(page, subject).click();
  await expect(page.locator("main li[aria-current='true'] header")).toBeVisible();
};

// Desktop and phone: the desktop project leaves out what is tagged @phone (playwright.config.ts).
for (const tag of ["", " @phone"])
  test.describe(`Vertrauenswürdige Domains${tag}`, () => {
    for (const theme of ["light", "dark"] as const)
      test(`die Firmenverwaltung trägt eine ähnliche Domain aus der Warnung ein (${theme})${tag}`, async ({
        page,
      }) => {
        const domain = `weber-haustechnik-${Date.now().toString(36)}.test`;
        const subject = await importMail("jonas", domain, "pass");
        await page.emulateMedia({ colorScheme: theme });
        await login(page, "jonas");
        try {
          await expect(line(page, subject)).toContainText("Ähnliche Domain");
          await open(page, subject);
          const warnings = page.getByRole("alert");
          await expect(warnings).toContainText(`Die Domain ${domain} sieht aus wie`);
          await expect(warnings.getByRole("button", { name: "Fehlalarm melden" })).toHaveCount(0);
          await warnings.getByRole("button", { name: "Als vertrauenswürdig eintragen" }).click();
          const dialog = page.getByRole("dialog", {
            name: "Domain als vertrauenswürdig eintragen?",
          });
          await expect(dialog.getByText(domain, { exact: true })).toBeVisible();
          await dialog.getByRole("button", { name: "Als vertrauenswürdig eintragen" }).click();
          await expect(dialog).toHaveCount(0);

          // Only the lookalike warning is gone: Reply-To and the attachment warn as before.
          await expect(warnings).not.toContainText("sieht aus wie");
          await expect(warnings).toContainText("angebote@agentur-post.test");
          await expect(
            page
              .getByRole("list", { name: "Anhänge" })
              .getByRole("listitem")
              .filter({ hasText: RISKY_EXE }),
          ).toContainText("Riskant");
          await page.getByRole("button", { name: "Details anzeigen" }).click();
          await expect(page.getByRole("region", { name: "Details der Mail" })).toContainText(
            `${domain} ist als vertrauenswürdig eingetragen.`,
          );

          // A mail under the same domain that is not confirmed warns again.
          const forged = await importMail("jonas", domain, "fail");
          await page.goto("/mail");
          await expect(line(page, forged)).toContainText("Ähnliche Domain");
          await expect(line(page, subject)).not.toContainText("Ähnliche Domain");

          // The list in the Firmenverwaltung has it.
          await page.goto("/settings?section=company-external");
          await expect(page.getByLabel("Vertrauenswürdige Domains")).toHaveValue(
            new RegExp(domain),
          );
        } finally {
          await untrust(page, domain);
        }
      });

    test(`andere melden nur einen Fehlalarm, und nur mit Adresse für Meldungen${tag}`, async ({
      page,
    }) => {
      const domain = `weber-haustechnik-${Date.now().toString(36)}.test`;
      const subject = await importMail("anna", domain, "pass");
      await login(page, "anna");
      await open(page, subject);
      const warnings = page.getByRole("alert");
      await expect(warnings).toContainText(`Die Domain ${domain} sieht aus wie`);
      await expect(warnings.getByRole("button")).toHaveCount(0);

      // An address for reports, for this page only: the server's setting stays as it is.
      await page.route("**/api/company/phishing-report", (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: { address: address("max") } })
          : route.fallback(),
      );
      // The list again: on the phone, the open mail fills the screen.
      await page.goto("/mail");
      await open(page, subject);
      await expect(warnings.getByRole("button")).toHaveText(["Fehlalarm melden"]);
      await warnings.getByRole("button", { name: "Fehlalarm melden" }).click();
      await expect(page.getByText(`Fehlalarm an ${address("max")} gemeldet`)).toBeVisible();
      // Still there: nobody hides it for themselves.
      await expect(warnings).toContainText(`Die Domain ${domain} sieht aus wie`);
    });
  });
