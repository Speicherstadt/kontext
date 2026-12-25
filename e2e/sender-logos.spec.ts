import { expect, type Page, test } from "@playwright/test";
import { createContact, deleteContact, listAddressBooks } from "../src/jmap/contacts";
import { address, jmapAs, login, mailboxAccountId, unique } from "./helpers";

/**
 * Logos der Absender. Der Server hat hier kein Internet, darum antwortet der Test an seiner Stelle
 * auf /api/logos; ob und neben wem ein Logo steht, entscheidet die App. Die Mails liegen fertig im
 * Posteingang, mit der Prüfung obenauf, die sonst Stalwart schreibt (src/lib/sender-check.ts).
 */
const LOGO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

const importMail = async (user: string, domain: string, dmarc: "pass" | "fail") => {
  const subject = unique(`Logo ${dmarc}`);
  const client = jmapAs(user);
  const accountId = await mailboxAccountId(user, user);
  const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
    "Mailbox/get",
    { accountId, properties: ["role"] },
  );
  const inbox = list.find((box) => box.role === "inbox")!.id;
  const raw = [
    `Authentication-Results: mx.weber-haustechnik.test; dmarc=${dmarc} header.from=${domain}`,
    `From: Rechnung <rechnung@${domain}>`,
    `To: <${address(user)}>`,
    `Subject: ${subject}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "",
    "Anbei die Rechnung.",
  ].join("\r\n");
  const { blobId } = await client.upload(accountId, raw, "message/rfc822");
  await client.call("Email/import", {
    accountId,
    emails: { m: { blobId, mailboxIds: { [inbox]: true }, receivedAt: new Date().toISOString() } },
  });
  return subject;
};

/** Ein Kontakt ohne Foto im Adressbuch von `mailbox`; eine andere Person als der Absender der Mails. */
const addContact = async (user: string, mailbox: string, domain: string) => {
  const client = jmapAs(user);
  const accountId = await mailboxAccountId(user, mailbox);
  const book = (await listAddressBooks(client, accountId)).find((b) => b.isDefault)!;
  const id = await createContact(client, accountId, book.id, {
    name: { components: [{ kind: "given", value: unique("Logokontakt") }], isOrdered: true },
    emails: { e: { "@type": "EmailAddress", address: `kontakt@${domain}` } },
  });
  return () => deleteContact(client, accountId, id);
};

const answerLogos = async (page: Page) => {
  await page.route("**/api/logos", async (route) => {
    const { domains } = route.request().postDataJSON() as { domains: string[] };
    await route.fulfill({ json: { logos: Object.fromEntries(domains.map((one) => [one, 1])) } });
  });
  await page.route("**/api/logos/*", (route) =>
    route.fulfill({ contentType: "image/png", body: LOGO }),
  );
};

const rowOf = (page: Page, subject: string) =>
  page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("listitem")
    .filter({ hasText: subject });

for (const [tag, user] of [
  ["", "jonas"],
  [" @phone", "anna"],
] as const)
  test(`zeigt das Logo nur neben bestätigten Mails bekannter Domains${tag}`, async ({ page }) => {
    const domain = `lieferant-${Date.now().toString(36)}.test`;
    // Im gemeinsamen Postfach zählt der Kontakt, im eigenen Adressbuch, das niemand sonst sieht, nicht.
    const removers = [
      await addContact(user, "info", domain),
      await addContact(user, user, `privat-${domain}`),
    ];
    try {
      const confirmed = await importMail(user, domain, "pass");
      const forged = await importMail(user, domain, "fail");
      const stranger = await importMail(user, `fremd-${domain}`, "pass");
      const ownContact = await importMail(user, `privat-${domain}`, "pass");
      await answerLogos(page);
      await login(page, user);
      const logo = `img[src="/api/logos/${domain}?v=1"]`;
      await expect(rowOf(page, confirmed).locator(logo)).toBeVisible();
      for (const other of [forged, stranger, ownContact]) {
        await expect(rowOf(page, other)).toBeVisible();
        await expect(rowOf(page, other).locator("img")).toHaveCount(0);
      }
      // Kontrastdesigns nehmen Flächen ihre Farbe; ein dunkles Logo braucht seine weiße.
      await page.emulateMedia({ colorScheme: "dark", forcedColors: "active" });
      await expect(rowOf(page, confirmed).locator(`span:has(> ${logo})`)).toHaveCSS(
        "background-color",
        "rgb(255, 255, 255)",
      );
      await page.emulateMedia({ colorScheme: null, forcedColors: null });
      await rowOf(page, confirmed).getByRole("link").click();
      await expect(page.locator("main").locator(logo).last()).toBeVisible();
    } finally {
      for (const remove of removers) await remove();
    }
  });

test("die Logos sind aus, bis die Firmenverwaltung sie einschaltet", async ({ page }) => {
  await login(page);
  /** Was der echte Server zum Schalter und zu einer Domain sagt. */
  const state = () =>
    page.evaluate(async () => {
      const setting = await (await fetch("/api/company/sender-logos")).json();
      const image = await fetch("/api/logos/firma.de");
      return { ...setting, image: image.status };
    });
  expect(await state()).toEqual({ enabled: false, image: 404 });
  await page.goto("/settings?section=company-external");
  const control = page.getByRole("switch", { name: "Logos der Absender zeigen" });
  await expect(control).toHaveAttribute("aria-checked", "false");
  await expect(control).toHaveAccessibleDescription(/fragt der Server die Websites der Absender/);
  try {
    await control.click();
    await expect(control).toHaveAttribute("aria-checked", "true");
    await expect.poll(async () => (await state()).enabled).toBe(true);
    await page.reload();
    await expect(control).toHaveAttribute("aria-checked", "true");
  } finally {
    await control.click();
    await expect(control).toHaveAttribute("aria-checked", "false");
    await expect.poll(async () => (await state()).enabled).toBe(false);
  }
});
