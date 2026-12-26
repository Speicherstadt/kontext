import { expect, type Page } from "@playwright/test";
import { CAPABILITIES } from "../src/jmap/client";
import { listMailboxes } from "../src/jmap/mail";
import { moveEmails } from "../src/jmap/mail-change";
import { scheduledFolder } from "../src/jmap/scheduled";
import { submissionEnvelope } from "../src/lib/envelope";
import { holdUntil } from "../src/lib/schedule";
import {
  address,
  inboxSubjects,
  jmapAs,
  mailboxAccountId,
  mailboxWithRole,
  removeMails,
  unique,
} from "./helpers";

const USING = [CAPABILITIES.core, CAPABILITIES.mail, CAPABILITIES.submission];

/**
 * A mail from the mailbox (info@, say) that the server holds for a day ("Später senden"), made
 * through JMAP as `user`, like the composer does it (src/jmap/mail-send.ts). `remove` stops the
 * submission first and then deletes the mail, so nothing ever goes out; `until`: hält nur bis dahin.
 */
export const holdMail = async (
  user: string,
  mailbox: string,
  subject: string,
  until = new Date(Date.now() + 86_400_000),
) => {
  const client = jmapAs(user);
  const accountId = await mailboxAccountId(user, mailbox);
  const drafts = await mailboxWithRole(client, accountId, "drafts");
  const sent = await mailboxWithRole(client, accountId, "sent");
  const { list } = await client.call<{ list: { id: string; email: string }[] }>(
    "Identity/get",
    { accountId },
    USING,
  );
  const from = address(mailbox);
  const identity = list.find((candidate) => candidate.email === from) ?? list[0]!;
  const to = address("anna");
  const [created, submitted] = await client.request(
    [
      [
        "Email/set",
        {
          accountId,
          create: {
            draft: {
              mailboxIds: { [drafts]: true },
              keywords: { $draft: true, $seen: true },
              from: [{ email: from }],
              to: [{ email: to }],
              subject,
              bodyValues: { text: { value: "Geplant, geht nicht raus." } },
              textBody: [{ partId: "text", type: "text/plain" }],
            },
          },
        },
        "0",
      ],
      [
        "EmailSubmission/set",
        {
          accountId,
          create: {
            send: {
              identityId: identity.id,
              emailId: "#draft",
              envelope: submissionEnvelope({
                from,
                recipients: [to],
                hold: { until: holdUntil(until) },
              }),
            },
          },
          onSuccessUpdateEmail: {
            "#send": {
              [`mailboxIds/${drafts}`]: null,
              [`mailboxIds/${sent}`]: true,
              "keywords/$draft": null,
            },
          },
        },
        "1",
      ],
    ],
    USING,
  );
  const emailId = (created![1].created as Record<string, { id: string }>).draft!.id;
  const submissionId = (submitted![1].created as Record<string, { id: string }>).send!.id;
  return {
    subject,
    accountId,
    emailId,
    submissionId,
    remove: async () => {
      await client.request(
        [
          [
            "EmailSubmission/set",
            { accountId, update: { [submissionId]: { undoStatus: "canceled" } } },
            "c",
          ],
          ["Email/set", { accountId, destroy: [emailId] }, "d"],
        ],
        USING,
      );
    },
  };
};

/**
 * Zeigt, dass eine Sendezeit vorbei ist, ohne eine Frist zu raten: Eine zweite Mail an Anna geht
 * zwei Sekunden danach raus. Ist sie da (`arrived`), wäre es die erste auch.
 * Stalwart begrenzt die Mails je Stunde nach Domain des Absenders und Empfänger, für beide also
 * gemeinsam: Nimmt es deshalb keine mehr an, fehlt auch die zweite, und der Test wird rot.
 */
export const mailAfter = async (sendAt: Date) => {
  const later = new Date(sendAt.getTime() + 2_000);
  const mail = await holdMail("sandra", "sandra", unique("Geht danach raus"), later);
  return {
    arrived: () =>
      expect.poll(() => inboxSubjects("anna"), { timeout: 30_000 }).toContain(mail.subject),
    remove: async () => {
      await mail.remove();
      await removeMails("anna", "anna", [mail.subject]);
    },
  };
};

/**
 * Legt eine Mail aus „Gesendet“ in „Geplant“ ab wie die App (src/features/scheduled/queries.ts):
 * erst die Zeit auf den Server, dann die Mail in den Ordner. `page` ist angemeldet wie `client`.
 */
export const fileMail = async (
  page: Page,
  client: ReturnType<typeof jmapAs>,
  { accountId, emailId }: { accountId: string; emailId: string },
  sendAt: Date,
) => {
  const put = await page.request.put("/api/scheduled", {
    data: { accountId, emailId, sendAt: sendAt.toISOString() },
  });
  if (!put.ok()) throw new Error(`/api/scheduled: ${put.status()}`);
  const mailboxes = await listMailboxes(client, accountId);
  const sent = await mailboxWithRole(client, accountId, "sent");
  const folder = await scheduledFolder(client, accountId, mailboxes);
  await moveEmails(client, accountId, [emailId], sent, folder);
};

/** Eine Mail, die im Ordner „Geplant“ bis `until` wartet; `page` ist als `user` angemeldet. */
export const planMail = async (
  page: Page,
  user: string,
  mailbox: string,
  subject: string,
  until?: Date,
) => {
  const sendAt = until ?? new Date(Date.now() + 86_400_000);
  const mail = await holdMail(user, mailbox, subject, sendAt);
  await fileMail(page, jmapAs(user), mail, sendAt);
  return mail;
};
