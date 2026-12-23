import { expect, test } from "@playwright/test";
import {
  addMail,
  address,
  findMail,
  jmapAs,
  login,
  mailboxAccountId,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";
import { copySeedMail } from "./own-mails";
import { mailboxHeading, mailboxNav } from "./sidebar";

const USER = "max";
const OFFER = "angebot-wartung@keller-elektro.test";

test.describe("Mail markieren", () => {
  test("Max markiert eine Mail: die ganze Zeile ist getönt und trägt die Flagge", async ({
    page,
  }) => {
    const subject = unique("Rückruf Heizung");
    await addMail(USER, USER, subject);
    await login(page, USER);
    try {
      const row = page
        .getByRole("list", { name: "Posteingang" })
        .getByRole("listitem")
        .filter({ hasText: subject });
      await row.getByText(subject).click();
      await page.getByRole("button", { name: "Markieren", exact: true }).click();
      await expect
        .poll(async () => (await findMail(USER, subject))?.keywords)
        .toContain("$flagged");

      // Offen und markiert: der kräftigere Ton (--flag-strong), mit der Flagge.
      const strong = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement("div"));
        probe.style.backgroundColor = "var(--flag-strong)";
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      });
      const line = row.locator(".group").first();
      await expect(line).toHaveCSS("background-color", strong);
      await expect(row.getByLabel("Markiert")).toBeVisible();

      await page.getByRole("button", { name: "Markierung entfernen" }).click();
      await expect(row.getByLabel("Markiert")).toHaveCount(0);
      await expect(line).not.toHaveCSS("background-color", strong);
    } finally {
      await removeMails(USER, USER, [subject]);
    }
  });

  test("jedes Postfach hat „Markiert“ mit Zahl und nur seinen Mails", async ({ page }) => {
    const mine = await copySeedMail("jonas", OFFER, { flagged: true });
    const shared = await copySeedMail("jonas", OFFER, { mailbox: "info", flagged: true });
    try {
      await login(page);
      const own = mailboxNav(page, "jonas").getByRole("link", { name: /^Markiert/ });
      await expect(own).toHaveText(/^Markiert\s*[1-9]\d*$/);
      await own.click();
      await expect(page).toHaveURL(
        new RegExp(`/mail/${await personalAccountId("jonas")}/flagged$`),
      );
      const list = page.getByRole("list", { name: "Markiert", exact: true });
      await expect(list.getByText(mine.subject)).toBeVisible();
      await expect(list.getByText(shared.subject)).toHaveCount(0);
      await expect(own).toHaveAttribute("aria-current", "page");

      await mailboxHeading(page, "info").click();
      const info = mailboxNav(page, "info").getByRole("link", { name: /^Markiert/ });
      await info.click();
      await expect(page).toHaveURL(
        new RegExp(`/mail/${await mailboxAccountId("jonas", "info")}/flagged$`),
      );
      await expect(page.getByRole("heading", { level: 1, name: /^Markiert/ })).toContainText(
        "info@",
      );
      await expect(list.getByText(shared.subject)).toBeVisible();
      await expect(list.getByText(mine.subject)).toHaveCount(0);
      // Das Postfach steht neben dem Titel, nicht in jeder Zeile.
      await expect(list.getByText("info@")).toHaveCount(0);
      await expect(info).toHaveAttribute("aria-current", "page");
      await expect(own).not.toHaveAttribute("aria-current", "page");

      // Geöffnet und beantwortet wird im Postfach der Liste.
      await list.getByText(shared.subject).click();
      await expect(page.getByRole("heading", { name: shared.subject })).toBeVisible();
      await page.getByRole("link", { name: "Antworten" }).first().click();
      await expect(page.getByLabel("Von", { exact: true })).toContainText("info@");
    } finally {
      await shared.remove();
      await mine.remove();
    }
  });

  test("„Neue Mail“ aus „Markiert“ von info@ geht als info@ raus", async ({ page }) => {
    await login(page);
    await page.goto(`/mail/${await mailboxAccountId("jonas", "info")}/flagged`);
    await expect(page.getByRole("heading", { level: 1, name: /^Markiert/ })).toBeVisible();
    await page.keyboard.press("c");
    await expect(page.getByLabel("Von", { exact: true })).toContainText("info@");
  });

  test("die Seitenleiste bleibt, wenn es das Postfach der Adresse nicht mehr gibt", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/mail/zzz/flagged");
    await expect(page.getByRole("link", { name: /^Alle Posteingänge/ })).toBeVisible();
  });

  test("ein Postfach, von dem nur ein Ordner freigegeben ist, hat mit markierter Mail „Markiert“", async ({
    page,
  }) => {
    const anna = jmapAs("anna");
    const accountId = await personalAccountId("anna");
    const name = unique("Für Jonas");
    const { created } = await anna.call<{ created: { f: { id: string } } }>("Mailbox/set", {
      accountId,
      create: { f: { name } },
    });
    const { id } = created.f;
    try {
      await anna.call("Email/set", {
        accountId,
        create: {
          mail: {
            mailboxIds: { [id]: true },
            keywords: { $flagged: true },
            from: [{ email: address("anna") }],
            subject: name,
            bodyValues: { text: { value: name } },
            textBody: [{ partId: "text", type: "text/plain" }],
          },
        },
      });
      const rights = { mayReadItems: true, maySetKeywords: true, maySetSeen: true };
      await anna.call("Mailbox/set", {
        accountId,
        update: { [id]: { shareWith: { [await personalAccountId("jonas")]: rights } } },
      });
      await login(page);
      await mailboxHeading(page, "anna").click();
      const nav = mailboxNav(page, "anna");
      await expect(nav.getByRole("link", { name })).toBeVisible();
      await expect(nav.getByRole("link", { name: /^Markiert/ })).toBeVisible();
    } finally {
      await anna.call("Mailbox/set", {
        accountId,
        destroy: [id],
        onDestroyRemoveEmails: true,
      });
    }
  });

  test("„Markiert“ am Handy: über die Ordner, und „Zurück“ bleibt in der Liste @phone", async ({
    page,
  }) => {
    await login(page, USER);
    const flagged = `/mail/${await personalAccountId(USER)}/flagged`;
    await page.goto(`/mail/${await personalAccountId(USER)}/inbox?folders=true`);
    await page.getByRole("link", { name: /^Markiert/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Markiert/ })).toBeVisible();
    await page.goto(`${flagged}?folders=true`);
    await page.getByRole("link", { name: "Zurück", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${flagged}$`));
    // Der Knopf zu den Ordnern nennt das Postfach.
    await expect(page.locator('header a[href*="folders=true"]')).toHaveText(address(USER));
  });
});
