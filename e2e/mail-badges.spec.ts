import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  addMail,
  jmapAs,
  login,
  mailboxAccountId,
  mailsWithSubject,
  personalAccountId,
  unique,
} from "./helpers";

const NAMESPACE = "kontext.firsttris.github.io";
const METADATA = [
  "urn:ietf:params:jmap:core",
  "urn:ietf:params:jmap:mail",
  "urn:ietf:params:jmap:metadata",
];

/**
 * The badge of a shared mailbox in "Alle Posteingänge" (#562): a screen reader reads which mailbox
 * it is, and in a full line beside an assignment it keeps the name up to the @ instead of
 * shrinking to its icon.
 */
const mailboxBadge = async (page: Page, narrowList: boolean) => {
  const subject = unique("Anfrage Wärmepumpe mit Speicher");
  const client = jmapAs("jonas");
  const info = await mailboxAccountId("jonas", "info");
  // From someone never written to: the line also carries „Erster Kontakt“.
  await addMail("jonas", "info", subject, {
    name: "Erika Test",
    email: `erika.${Date.now()}@example.test`,
  });
  try {
    const [mail] = await mailsWithSubject(client, info, [subject], []);
    await client.call(
      "Email/set",
      {
        accountId: info,
        update: {
          [mail!.id]: { [`metadata/${NAMESPACE}`]: { assignee: await personalAccountId("anna") } },
        },
      },
      METADATA,
    );
    await login(page);
    // The narrowest list beside an open mail.
    if (narrowList) await page.setViewportSize({ width: 800, height: 900 });
    await page.goto("/mail/all/inbox");
    const row = page
      .getByRole("list", { name: "Alle Posteingänge" })
      .getByRole("link", { name: /Gemeinsames Postfach info@weber-haustechnik\.test/ })
      .filter({ hasText: subject });
    await expect(row).toContainText("Erster Kontakt");
    await expect(row).toContainText("Anna");

    const kept = row.getByText("info@", { exact: true });
    const badge = kept.locator("..");
    const box = (locator: Locator) => locator.boundingBox().then((found) => found!);
    const [keptBox, badgeBox, rowBox] = await Promise.all([box(kept), box(badge), box(row)]);
    expect(keptBox.width).toBeGreaterThan(20);
    // Whole inside the badge, and the badge inside the line, not cut off at its end.
    expect(keptBox.x + keptBox.width).toBeLessThanOrEqual(badgeBox.x + badgeBox.width);
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
  } finally {
    const ids = (await mailsWithSubject(client, info, [subject], [])).map((found) => found.id);
    if (ids.length) await client.call("Email/set", { accountId: info, destroy: ids });
  }
};

test("Postfach-Abzeichen: vorgelesen und in voller Zeile nie nur das Symbol (#562)", async ({
  page,
}) => mailboxBadge(page, true));

test("Postfach-Abzeichen am Handy @phone", async ({ page }) => mailboxBadge(page, false));
