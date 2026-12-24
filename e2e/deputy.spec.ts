import { expect, type Page, test } from "@playwright/test";
import { planMail } from "./held-mail";
import {
  addMail,
  address,
  choose,
  findMails,
  jmapAs,
  login,
  personalAccountId,
  removeMails,
  revokeDeputy,
  unique,
} from "./helpers";
import { mailboxHeading, mailboxNav, newFolderButton, openMailbox } from "./sidebar";

const grantToMax = async (page: Page, level: "Lesen" | "Bearbeiten" = "Lesen") => {
  await page.goto("/settings?section=deputy");
  await choose(page.getByLabel("Kollegin oder Kollege"), "Max Becker");
  await choose(page.getByLabel("Zugriff", { exact: true }), level);
  await page.getByRole("button", { name: "Freigeben" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Freigegeben für Max Becker" }),
  ).toBeVisible();
};

const revokeFromMax = (page: Page) =>
  page.getByRole("button", { name: "Alles entziehen: Max Becker" }).click();

/**
 * Sandra gives Max her mailbox and calendar to read, then takes it all back. Max and Sandra are
 * used least by tests that look at others' mailboxes; the clean-up runs even when a step fails.
 */
test.describe("Vertretung", () => {
  test("Sandra gibt Max Postfach und Kalender zum Lesen und entzieht alles wieder", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const sandraAccount = async () =>
      Object.entries((await jmapAs("max").getSession()).accounts).find(
        ([, account]) => account.name === address("sandra"),
      )?.[0];
    try {
      // Max has Kontext open all along: what comes and goes shows without loading it again.
      const max = await (await browser.newContext()).newPage();
      await login(max, "max");
      const mailbox = mailboxHeading(max, "sandra");
      await expect(max.getByRole("list", { name: "Posteingang" })).toBeVisible();
      await expect(mailbox).toHaveCount(0);
      const maxCalendar = await max.context().newPage();
      await maxCalendar.goto("/calendar");
      const calendar = maxCalendar.getByRole("checkbox", { name: /Sandra Klein/ });
      await expect(maxCalendar.getByRole("button", { name: "Kalender verwalten" })).toBeVisible();
      await expect(calendar).toHaveCount(0);

      await login(page, "sandra");
      await page.goto("/settings?section=deputy");
      await choose(page.getByLabel("Kollegin oder Kollege"), "Max Becker");
      await choose(page.getByLabel("Zugriff", { exact: true }), "Lesen");
      await page.getByRole("checkbox", { name: "Kontakte" }).uncheck();
      await page.getByRole("button", { name: "Freigeben" }).click();
      await expect(
        page.getByRole("status").filter({ hasText: "Freigegeben für Max Becker" }),
      ).toBeVisible();
      const list = page.getByRole("list", { name: "Wer hat Zugriff" });
      await expect(list.getByRole("listitem").filter({ hasText: "Max Becker" })).toContainText(
        "Postfach: Lesen · Kalender: Lesen",
      );

      // Max sees Sandra's mailbox under "Postfächer" and her calendar's events.
      await expect(mailbox.first()).toBeVisible();
      await expect(calendar).toBeVisible();
      // With "Lesen" Stalwart refuses folders in her mailbox, so it has no "+"; Max's own keeps it.
      // The "+" shows on hover only on the desktop, so count it instead of checking visibility, and
      // only once her folders are there.
      await mailbox.first().click();
      await expect(
        mailboxNav(max, "sandra").getByRole("link", { name: /^(Posteingang|Inbox)/ }),
      ).toBeVisible();
      await expect(newFolderButton(max, "sandra")).toHaveCount(0);
      await expect(newFolderButton(max, "max")).toHaveCount(1);
      const accountId = await sandraAccount();
      expect(accountId).toBeDefined();
      // Kontext's own server follows at once, too: it keeps who sees what for half a minute.
      const boards = () =>
        max.evaluate(async () => Object.keys((await (await fetch("/api/tasks")).json()).boards));
      expect(await boards()).toContain(accountId);
      const calendars = await jmapAs("max").call<{
        list: { myRights: { mayReadItems: boolean } }[];
      }>("Calendar/get", { accountId });
      expect(calendars.list.every((calendar) => calendar.myRights.mayReadItems)).toBe(true);
      // Contacts were not ticked: Stalwart refuses her address books outright.
      await expect(jmapAs("max").call("AddressBook/get", { accountId })).rejects.toThrow();

      await page.getByRole("button", { name: "Alles entziehen: Max Becker" }).click();
      await expect(
        page.getByRole("status").filter({ hasText: "Zugriff für Max Becker entzogen" }),
      ).toBeVisible();
      await expect(list.getByRole("listitem").filter({ hasText: "Max Becker" })).toHaveCount(0);
      await expect.poll(sandraAccount).toBeUndefined();
      await expect(mailbox).toHaveCount(0);
      await expect(calendar).toHaveCount(0);
      expect(await boards()).not.toContain(accountId);
      // Her free and busy times stay, like for every colleague.
      const mine = await jmapAs("sandra").call<{
        list: {
          shareWith: Record<string, { mayReadFreeBusy?: boolean; mayReadItems?: boolean }>;
        }[];
      }>("Calendar/get", { accountId: await personalAccountId("sandra") });
      // In Stalwart a principal's id is also its account id.
      const maxId = await personalAccountId("max");
      expect(mine.list[0]!.shareWith[maxId]).toMatchObject({
        mayReadFreeBusy: true,
        mayReadItems: false,
      });
    } finally {
      await revokeDeputy("sandra", "max");
    }
  });

  test("Entzogen, während Max darin liest: die Mail geht zu, seine angefangene Antwort bleibt", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const subject = unique("Vertretung offen");
    const answer = "Ich kümmere mich darum.";
    const ownInbox = new RegExp(`/mail/${await personalAccountId("max")}/`);
    try {
      await addMail("sandra", "sandra", subject);
      const max = await (await browser.newContext()).newPage();
      await login(max, "max");
      await login(page, "sandra");
      const openMail = async () => {
        await openMailbox(max, "sandra");
        await max.getByRole("listitem").filter({ hasText: subject }).first().click();
        await expect(max.getByRole("heading", { name: subject })).toBeVisible();
      };

      await grantToMax(page);
      await openMail();
      await revokeFromMax(page);
      await expect(mailboxNav(max, "sandra")).toHaveCount(0);
      await expect(max).toHaveURL(ownInbox);
      await expect(max.getByText(subject)).toHaveCount(0);

      // The same in "Markiert" of her mailbox, a list of its own.
      await grantToMax(page);
      await expect(mailboxNav(max, "sandra")).toBeVisible();
      await max.goto(`/mail/${await personalAccountId("sandra")}/flagged`);
      await expect(max.getByRole("heading", { level: 1, name: /^Markiert/ })).toBeVisible();
      await revokeFromMax(page);
      await expect(mailboxNav(max, "sandra")).toHaveCount(0);
      await expect(max).toHaveURL(ownInbox);

      await grantToMax(page);
      await openMail();
      await max.getByRole("link", { name: /Antworten an Erika/ }).click();
      const text = max.locator(".ProseMirror");
      await expect(text).toContainText("Eine Mail nur für diesen Test.");
      await text.press("ControlOrMeta+Home");
      await text.pressSequentially(answer);
      await revokeFromMax(page);
      await expect(mailboxNav(max, "sandra")).toHaveCount(0);
      await expect(text).toContainText(answer);
      // Closing keeps it as a draft, now in his own mailbox, and leaves Sandra's.
      await max.getByRole("button", { name: "Schließen", exact: true }).click();
      await expect(max).toHaveURL(ownInbox);
      await expect
        .poll(async () =>
          (await findMails("max", "max", [`Re: ${subject}`])).map(({ folder }) => folder),
        )
        .toEqual(["drafts"]);
    } finally {
      await revokeDeputy("sandra", "max");
      await removeMails("sandra", "sandra", [subject]);
      await removeMails("max", "max", [`Re: ${subject}`]);
    }
  });

  test("Max sieht Sandras geplante Mail mit ihrer Zeit, kann sie aber nicht stoppen", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const subject = unique("Geplant von Sandra");
    await login(page, "sandra");
    try {
      // Erst freigegeben, dann geplant: Der neue Ordner übernimmt die Freigabe von „Gesendet“.
      await grantToMax(page, "Bearbeiten");
      const mail = await planMail(page, "sandra", "sandra", subject);
      const max = await (await browser.newContext()).newPage();
      await login(max, "max");
      await openMailbox(max, "sandra");
      await mailboxNav(max, "sandra")
        .getByRole("link", { name: /^Geplant/ })
        .click();
      const row = max.getByRole("listitem").filter({ hasText: subject });
      await expect(row).toContainText("Geplant ·");
      await row.click();
      await expect(max.getByText(/^Wird .* gesendet/)).toBeVisible();
      await expect(max.getByRole("button", { name: "Nicht senden" })).toHaveCount(0);
      // Gelöscht ginge sie trotzdem raus: Die Mail bleibt.
      await max.getByRole("button", { name: "Löschen", exact: true }).click();
      await expect(max.getByRole("alert")).toContainText("Den Versand kann nur stoppen");
      expect((await findMails("sandra", "sandra", [subject])).map((m) => m.folder)).toEqual([
        "scheduled",
      ]);
      await mail.remove();
    } finally {
      await revokeDeputy("sandra", "max");
      await removeMails("sandra", "sandra", [subject]);
    }
  });
});
