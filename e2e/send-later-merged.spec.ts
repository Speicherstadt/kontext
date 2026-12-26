/**
 * Geplante Mails, deren Unterhaltung Stalwart bis zur Sendezeit mit einer anderen zusammenlegt
 * (#726): Die Mail bekommt eine neue Kennung, der Versand und Kontext kennen die alte.
 */
import { expect, type Page, test } from "@playwright/test";
import { stopSending } from "../src/jmap/scheduled";
import { copySent } from "../src/jmap/sent-copy";
import { fileMail, mailAfter, planMail } from "./held-mail";
import {
  findMails,
  inboxSubjects,
  jmapAs,
  login,
  mailboxWithRole,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";
import { mergeThread } from "./merged-thread";

/** Wo die geplante Mail selbst liegt, ohne die Antworten in ihrer Unterhaltung. */
const foldersOf = async (mailbox: string, subject: string) =>
  (await findMails("jonas", mailbox, [subject]))
    .filter((mail) => mail.subject === subject)
    .map(({ folder }) => folder);

const plan = (page: Page, mailbox: string, subject: string, inMs: number) =>
  planMail(page, "jonas", mailbox, subject, new Date(Date.now() + inMs));

test.describe("Geplant, danach die Unterhaltung zusammengelegt", () => {
  test.setTimeout(90_000);

  test("eine verschickte Mail liegt ohne offenes Kontext unter Gesendet, eine andere bleibt", async ({
    page,
  }) => {
    const subject = unique("Zusammengelegt verschickt");
    const other = unique("Wartet weiter");
    await login(page);
    const waiting = await plan(page, "info", other, 86_400_000);
    const mail = await plan(page, "info", subject, 8_000);
    await page.goto("about:blank");
    try {
      expect(await mergeThread("jonas", mail)).not.toBe(mail.emailId);
      expect(await foldersOf("info", subject)).toEqual(["scheduled"]);
      await expect.poll(() => inboxSubjects("anna"), { timeout: 30_000 }).toContain(subject);
      await expect.poll(() => foldersOf("info", subject), { timeout: 15_000 }).toEqual(["sent"]);
      expect(await foldersOf("info", other)).toEqual(["scheduled"]);
    } finally {
      await waiting.remove();
      await removeMails("jonas", "info", [subject]);
      await removeMails("anna", "anna", [subject]);
    }
  });

  test("eine gestoppte wird zur Sendezeit ein Entwurf, die eigene Kopie kommt in den Papierkorb", async ({
    page,
  }) => {
    const subject = unique("Zusammengelegt gestoppt");
    await login(page);
    const until = new Date(Date.now() + 10_000);
    const mail = await planMail(page, "jonas", "info", subject, until);
    const client = jmapAs("jonas");
    const own = await personalAccountId("jonas");
    try {
      const sentId = await mailboxWithRole(client, own, "sent");
      const source = { fromAccountId: mail.accountId, emailId: mail.emailId, accountId: own };
      const copyId = await copySent(client, { ...source, sentId });
      const copy = { accountId: own, emailId: copyId, subject };
      await fileMail(page, client, copy, until);
      const merged = await mergeThread("jonas", mail);
      await mergeThread("jonas", copy);
      expect((await stopSending(client, mail.accountId, [merged])).stopped).toEqual([merged]);
      const folders = async () => [
        ...(await foldersOf("info", subject)),
        ...(await foldersOf("jonas", subject)),
      ];
      expect(await folders()).toEqual(["scheduled", "scheduled"]);
      await expect.poll(folders, { timeout: 30_000 }).toEqual(["drafts", "trash"]);
      expect(await inboxSubjects("anna")).not.toContain(subject);
    } finally {
      await removeMails("jonas", "info", [subject]);
      await removeMails("jonas", "jonas", [subject]);
    }
  });

  test("Liste und Mail zeigen die Sendezeit, „Nicht senden“ macht sie zum Entwurf", async ({
    page,
  }) => {
    const subject = unique("Zusammengelegt zurückgeholt");
    await login(page);
    const sendAt = new Date(Date.now() + 15_000);
    const mail = await planMail(page, "jonas", "jonas", subject, sendAt);
    const next = await mailAfter(sendAt);
    try {
      await mergeThread("jonas", mail);
      await page
        .getByRole("link", { name: /^Alle Geplanten|^Geplant/ })
        .first()
        .click();
      const row = page.getByRole("listitem").filter({ hasText: subject });
      await expect(row).toContainText("Geplant ·");
      await row.getByRole("link").first().click();
      await expect(page.getByText(/^Wird .* gesendet/)).toBeVisible();
      await page.getByRole("button", { name: "Nicht senden" }).click();
      await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(subject);
      await expect.poll(() => foldersOf("jonas", subject)).toEqual(["drafts"]);
      // Über die Sendezeit hinaus: Sie geht nicht raus.
      await next.arrived();
      expect(await inboxSubjects("anna")).not.toContain(subject);
      expect(await foldersOf("jonas", subject)).toEqual(["drafts"]);
    } finally {
      await next.remove();
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});
