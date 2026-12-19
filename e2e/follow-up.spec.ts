import { expect, type Page, test } from "@playwright/test";
import {
  choose,
  jmapAs,
  login,
  mailsWithSubject,
  personalAccountId,
  removeMails,
  unique,
} from "./helpers";

type Reminder = { emailId: string; until: string; followUp?: boolean };

/** Writes to Anna with "Erinnern, wenn keine Antwort kommt" until tomorrow morning, and sends. */
const sendWithReminder = async (page: Page, subject: string) => {
  await page.getByRole("link", { name: "Neue Mail" }).first().click();
  await page.getByRole("combobox", { name: "An" }).fill("anna@weber-haustechnik.test");
  await page.keyboard.press("Enter");
  await page.getByLabel("Betreff").fill(subject);
  await page.getByRole("textbox", { name: "Ihre Nachricht …" }).click();
  await page.keyboard.type("Passt der Termin am Donnerstag?");
  const toggle = page.getByRole("button", { name: "Erinnern, wenn keine Antwort kommt" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const when = page.getByRole("combobox", { name: "Erinnern, wenn keine Antwort bis" });
  // Switched on, it starts a week ahead, like the Wiedervorlage's last choice.
  await expect(when).toContainText(/^In einer Woche 08:00/);
  await choose(when, /^Morgen 08:00/);
  await page.getByRole("button", { name: "Senden", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Mail gesendet" })).toBeVisible();
};

/** The sent mail in Jonas's account: id, Message-ID and folders. */
const sentMail = async (subject: string) => {
  const accountId = await personalAccountId("jonas");
  const mails = await mailsWithSubject<{
    messageId: string[];
    mailboxIds: Record<string, boolean>;
  }>(jmapAs("jonas"), accountId, [subject], ["messageId", "mailboxIds"]);
  // Not the answer ("Re: …"), which has the subject in it too.
  return { accountId, ...mails.find((mail) => mail.subject === subject)! };
};

/**
 * Mails a test sent and got go again: a mail that came back unread would stay at the top of
 * Jonas's inbox under "Wieder vorgelegt" for the tests that follow (snooze.spec.ts).
 */
const removeAll = async (subject: string) => {
  await removeMails("jonas", "jonas", [subject]);
  await removeMails("anna", "anna", [subject]);
};

const remindersOf = async (page: Page, accountId: string): Promise<Reminder[]> =>
  (
    (await (
      await page.request.get(`/api/snoozes?accountId=${encodeURIComponent(accountId)}`)
    ).json()) as { snoozes: Reminder[] }
  ).snoozes;

/** Tomorrow is long; the server's time is set to now, as the time picked by hand would. */
const dueNow = async (page: Page, accountId: string, emailId: string) => {
  const response = await page.request.put("/api/snoozes", {
    data: {
      accountId,
      emailIds: [emailId],
      until: new Date(Date.now() + 2000).toISOString(),
      followUp: true,
    },
  });
  expect(response.ok()).toBe(true);
};

test.describe("Erinnern, wenn keine Antwort kommt", () => {
  test("ohne Antwort liegt die gesendete Mail wieder oben im Posteingang", async ({ page }) => {
    const subject = unique("Termin Donnerstag");
    try {
      await login(page);
      await sendWithReminder(page, subject);
      await expect.poll(async () => (await sentMail(subject)).id).toBeTruthy();
      const { accountId, id } = await sentMail(subject);
      const [reminder] = (await remindersOf(page, accountId)).filter((r) => r.emailId === id);
      expect(reminder?.followUp).toBe(true);

      await dueNow(page, accountId, id);
      await page.getByRole("link", { name: "Posteingang" }).first().click();
      const inbox = page.getByRole("list", { name: "Posteingang" });
      const back = inbox.getByRole("listitem").filter({ hasText: "Wieder vorgelegt" });
      await expect(back).toContainText(subject, { timeout: 15_000 });
      // Still in Sent as well: it only shows up in the inbox.
      expect(Object.keys((await sentMail(subject)).mailboxIds)).toHaveLength(2);
    } finally {
      await removeAll(subject);
    }
  });

  test("eine Antwort im Gespräch hebt die Erinnerung auf", async ({ page }) => {
    const subject = unique("Angebot Wartung");
    try {
      await login(page);
      await sendWithReminder(page, subject);
      await expect.poll(async () => (await sentMail(subject)).id).toBeTruthy();
      const { accountId, id, messageId, mailboxIds } = await sentMail(subject);

      // Anna's answer, straight into Jonas's inbox, naming the sent mail as a mail program does.
      const client = jmapAs("jonas");
      const { list } = await client.call<{ list: { id: string; role: string | null }[] }>(
        "Mailbox/get",
        { accountId, properties: ["role"] },
      );
      await client.call("Email/set", {
        accountId,
        create: {
          a: {
            mailboxIds: { [list.find((box) => box.role === "inbox")!.id]: true },
            from: [{ name: "Anna Weber", email: "anna@weber-haustechnik.test" }],
            to: [{ name: null, email: "jonas@weber-haustechnik.test" }],
            subject: `Re: ${subject}`,
            inReplyTo: messageId,
            references: messageId,
            receivedAt: new Date().toISOString(),
            bodyValues: { b: { value: "Passt, bis Donnerstag." } },
            textBody: [{ partId: "b", type: "text/plain" }],
          },
        },
      });

      await dueNow(page, accountId, id);
      await expect
        .poll(async () => (await remindersOf(page, accountId)).some((r) => r.emailId === id), {
          timeout: 15_000,
        })
        .toBe(false);
      // Only in Sent, as before.
      expect((await sentMail(subject)).mailboxIds).toEqual(mailboxIds);
    } finally {
      await removeAll(subject);
    }
  });
});
