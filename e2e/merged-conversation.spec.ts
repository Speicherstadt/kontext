import { expect, test } from "@playwright/test";
import type { JmapClient } from "../src/jmap/client";
import { planMail } from "./held-mail";
import {
  findMails,
  inboxSubjects,
  jmapAs,
  login,
  mailboxWithRole,
  removeMails,
  unique,
} from "./helpers";

type Planned = { accountId: string; emailId: string; subject: string };

/** Eine empfangene Mail im Posteingang, die auf `references` antwortet. */
const receive = async (
  client: JmapClient,
  { accountId, subject }: Planned,
  messageId: string,
  references?: string[],
) => {
  const email = {
    mailboxIds: { [await mailboxWithRole(client, accountId, "inbox")]: true },
    from: [{ email: "kunde@extern.test" }],
    subject,
    messageId: [messageId],
    references,
    bodyValues: { text: { value: "Antwort" } },
    textBody: [{ partId: "text", type: "text/plain" }],
  };
  await client.call("Email/set", { accountId, create: { mail: email } });
};

/**
 * Legt die Unterhaltung der geplanten Mail mit einer größeren zusammen: Eine Mail antwortet auf
 * beide. Stalwart gibt der geplanten Mail dabei eine neue Kennung.
 */
const mergeConversation = async (client: JmapClient, mail: Planned) => {
  const { list } = await client.call<{ list: { messageId: string[] }[] }>("Email/get", {
    accountId: mail.accountId,
    ids: [mail.emailId],
    properties: ["messageId"],
  });
  const other = `${crypto.randomUUID()}@extern.test`;
  await receive(client, mail, other);
  await receive(client, mail, `${crypto.randomUUID()}@extern.test`, [other]);
  await receive(client, mail, `${crypto.randomUUID()}@extern.test`, [
    other,
    list[0]!.messageId[0]!,
  ]);
  const planned = await plannedMail(mail.subject);
  expect(planned?.id).not.toBe(mail.emailId);
};

const outgoing = async (subject: string) =>
  (await findMails("jonas", "jonas", [subject])).filter(({ folder }) => folder !== "inbox");

const plannedMail = async (subject: string) =>
  (await outgoing(subject)).find(({ folder }) => folder === "scheduled");

test.describe("Geplante Mail, deren Unterhaltung mit einer anderen zusammengelegt wurde", () => {
  test("liegt nach dem Versand ohne offenes Kontext unter Gesendet", async ({ page }) => {
    const subject = unique("Zusammengelegt und raus");
    await login(page);
    try {
      const sendAt = new Date(Date.now() + 10_000);
      await mergeConversation(
        jmapAs("jonas"),
        await planMail(page, "jonas", "jonas", subject, sendAt),
      );
      await page.goto("about:blank");
      await expect.poll(() => inboxSubjects("anna"), { timeout: 30_000 }).toContain(subject);
      await expect
        .poll(async () => (await outgoing(subject)).map(({ folder }) => folder), {
          timeout: 15_000,
        })
        .toEqual(["sent"]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
      await removeMails("anna", "anna", [subject]);
    }
  });

  test("zeigt ihre Sendezeit und lässt sich mit Nicht senden zurückholen", async ({ page }) => {
    const subject = unique("Zusammengelegt und zurück");
    await login(page);
    try {
      const mail = await planMail(page, "jonas", "jonas", subject);
      await mergeConversation(jmapAs("jonas"), mail);
      await page.reload();
      await page.getByRole("link", { name: /^Geplant/ }).click();
      const row = page
        .getByRole("list", { name: "Geplant" })
        .getByRole("link", { name: new RegExp(subject) });
      await expect(row).toContainText("Geplant ·");
      await row.click();
      await expect(page.getByText(/^Wird .* gesendet/)).toBeVisible();
      await page.getByRole("button", { name: "Nicht senden" }).click();
      await expect(page.getByRole("textbox", { name: "Betreff" })).toHaveValue(subject);
      expect((await outgoing(subject)).map(({ folder }) => folder)).toEqual(["drafts"]);
    } finally {
      await removeMails("jonas", "jonas", [subject]);
    }
  });
});
