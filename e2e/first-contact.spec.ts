import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { assertSetOk } from "../src/jmap/client";
import { address, jmapAs, login, mailboxWithRole, personalAccountId, unique } from "./helpers";
import { atRest } from "./motion";
import { deliverMail } from "./protocols";

/** The visible mark; its explanation is a tooltip and read out with it. */
const mark = (scope: Locator) => scope.getByText("Erster Kontakt", { exact: true });

/** An address nobody in the test data had mail with. */
const newAddress = (name: string) =>
  `${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@kunde.example.test`;

/** Over SMTP like from the internet: Stalwart writes Authentication-Results on top. */
const deliverFrom = (from: string, subject: string) =>
  deliverMail({
    from,
    fromName: "Nora Neumann",
    to: address("max"),
    subject,
    body: "Guten Tag, wir planen ein neues Bad und hätten gern ein Angebot.",
  });

/** Stalwart keeps receivedAt in seconds: the second mail must come a second later. */
const nextSecond = () => new Promise((resolve) => setTimeout(resolve, 1100));

const row = (page: Page, subject: string) =>
  page
    .getByRole("list", { name: "Posteingang" })
    .getByRole("listitem")
    .filter({ hasText: subject });

const open = async (page: Page, subject: string) => {
  await row(page, subject).click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
};

/**
 * Waits until Stalwart's full-text index finds `count` mails with the address: the hint asks with
 * from/to, which Stalwart answers from that index, filled in the background (helpers.ts
 * `recentMails`).
 */
const indexed = async (field: "from" | "to", address: string, count: number) => {
  const client = jmapAs("max");
  const accountId = await personalAccountId("max");
  await expect
    .poll(
      async () =>
        (
          await client.call<{ ids: string[] }>("Email/query", {
            accountId,
            filter: { [field]: `"${address}"` },
          })
        ).ids.length,
      { timeout: 20_000 },
    )
    .toBe(count);
};

/** The first mail and a second one from a new address, a second apart. */
const twoFromNewSender = async () => {
  const first = unique("Anfrage Bad");
  const second = unique("Nachtrag Bad");
  const sender = newAddress("nora");
  await deliverFrom(sender, first);
  await nextSecond();
  await deliverFrom(sender, second);
  await indexed("from", sender, 2);
  return { first, second };
};

/** A mail Max sent to `to` an hour ago, as if answered from another program. */
const sentTo = async (to: string) => {
  const client = jmapAs("max");
  const accountId = await personalAccountId("max");
  const sent = await mailboxWithRole(client, accountId, "sent");
  const result = await client.call("Email/set", {
    accountId,
    create: {
      m: {
        mailboxIds: { [sent]: true },
        keywords: { $seen: true },
        from: [{ name: "Max Becker", email: address("max") }],
        to: [{ name: null, email: to }],
        subject: unique("Unser Angebot"),
        receivedAt: new Date(Date.now() - 3_600_000).toISOString(),
        bodyValues: { b: { value: "Anbei unser Angebot." } },
        textBody: [{ partId: "b", type: "text/plain" }],
      },
    },
  });
  assertSetOk(result, "Email/set");
};

test.describe("Hinweis „Erster Kontakt“", () => {
  test("an der Anfrage der Hausverwaltung aus den Testdaten", async ({ page }) => {
    const subject = "Anfrage Wartung für drei Mehrfamilienhäuser";
    await login(page);
    await expect(mark(row(page, subject))).toBeVisible();
    await open(page, subject);
    await expect(mark(page.locator("main li[aria-current='true'] header"))).toBeVisible();
    // Kam wie von außen: die Prüfung des Absenders hat etwas zu zeigen.
    await page.getByRole("button", { name: "Details anzeigen" }).click();
    await expect(page.getByRole("region", { name: "Details der Mail" })).toContainText("DMARC");
  });

  test("nur an der ersten Mail einer neuen Adresse, in Liste und Leseansicht", async ({ page }) => {
    const { first, second } = await twoFromNewSender();
    await login(page, "max");
    await expect(mark(row(page, first))).toBeVisible();
    await expect(row(page, first)).toContainText("Bisher keine Mails mit dieser Adresse");
    await expect(row(page, second)).toBeVisible();
    await expect(mark(row(page, second))).toHaveCount(0);

    await open(page, first);
    await expect(mark(page.locator("main li[aria-current='true'] header"))).toBeVisible();
    await open(page, second);
    await expect(mark(page.locator("main li[aria-current='true'] header"))).toHaveCount(0);
  });

  test("nicht nach einer Mail an die Adresse und nicht ohne Prüfung von außen", async ({
    page,
  }) => {
    const answered = unique("Rückfrage Heizung");
    const known = newAddress("bekannt");
    await sentTo(known);
    await indexed("to", known, 1);
    await deliverFrom(known, answered);
    // Put in directly, like an imported mail or one from a colleague: no Authentication-Results.
    const inside = unique("Ohne Prüfung");
    const client = jmapAs("max");
    const accountId = await personalAccountId("max");
    const inbox = await mailboxWithRole(client, accountId, "inbox");
    assertSetOk(
      await client.call("Email/set", {
        accountId,
        create: {
          m: {
            mailboxIds: { [inbox]: true },
            from: [{ name: null, email: newAddress("intern") }],
            to: [{ name: null, email: address("max") }],
            subject: inside,
            receivedAt: new Date().toISOString(),
            bodyValues: { b: { value: "Hallo" } },
            textBody: [{ partId: "b", type: "text/plain" }],
          },
        },
      }),
      "Email/set",
    );
    await login(page, "max");
    await expect(row(page, answered)).toBeVisible();
    await expect(row(page, inside)).toBeVisible();
    await expect(mark(row(page, answered))).toHaveCount(0);
    await expect(mark(row(page, inside))).toHaveCount(0);
  });

  test("am Handy in Liste und Leseansicht @phone", async ({ page }) => {
    const { first, second } = await twoFromNewSender();
    await login(page, "max");
    await expect(mark(row(page, first))).toBeVisible();
    await expect(mark(row(page, second))).toHaveCount(0);
    await open(page, first);
    await expect(mark(page.locator("main li[aria-current='true'] header"))).toBeVisible();
  });

  for (const theme of ["light", "dark"] as const) {
    test(`lesbar im ${theme === "light" ? "hellen" : "dunklen"} Design`, async ({ page }) => {
      const { first } = await twoFromNewSender();
      await page.emulateMedia({ colorScheme: theme });
      await login(page, "max");
      await open(page, first);
      await expect(mark(row(page, first))).toBeVisible();
      await expect(mark(page.locator("main li[aria-current='true'] header"))).toBeVisible();
      await atRest(page);
      const { violations } = await new AxeBuilder({ page })
        .include("main li[aria-current='true'] header")
        .include('ul[aria-label="Posteingang"]')
        .withRules(["color-contrast"])
        .analyze();
      expect(violations).toEqual([]);
    });
  }
});
