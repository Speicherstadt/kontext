import { CAPABILITIES } from "../src/jmap/client";
import { submissionEnvelope } from "../src/lib/envelope";
import { address, jmapAs, mailboxAccountId, mailboxWithRole } from "./helpers";

const USING = [CAPABILITIES.core, CAPABILITIES.mail, CAPABILITIES.submission];

/**
 * A mail from the mailbox (info@, say) that the server holds for a day ("Später senden"), made
 * through JMAP as `user`, like the composer does it (src/jmap/mail-send.ts). `remove` stops the
 * submission first and then deletes the mail, so nothing ever goes out.
 */
export const holdMail = async (user: string, mailbox: string, subject: string) => {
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
  const until = `${new Date(Date.now() + 86_400_000).toISOString().slice(0, 19)}Z`;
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
              envelope: submissionEnvelope({ from, recipients: [to], hold: { until } }),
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
