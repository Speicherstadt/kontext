/**
 * Der Ordner „Geplant“ (JMAP-Rolle „scheduled“, IMAP \Scheduled, RFC 9979 §8.2) und der Versand
 * seiner Mails. Stalwart hält eine geplante Mail als `EmailSubmission` (RFC 8621 §7), getrennt von der
 * Mail selbst: Wer sie löscht, muss zuerst den Versand stoppen.
 */
import { findRole } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { SCHEDULED_NAME } from "../../server/scheduled/scheduled";
import { assertSetOk, CAPABILITIES, isJmapError, type JmapClient } from "./client";
import { createMailbox } from "./mail-change";
import { COPY_MARK } from "./sent-copy";
import type { Mailbox } from "./types";

const USING = [CAPABILITIES.core, CAPABILITIES.mail, CAPABILITIES.submission];

/**
 * Der Ordner „Geplant“, beim ersten Mal angelegt: mit den Freigaben von „Gesendet“, damit
 * Vertretungen und wer nur liest, ihn auch sehen.
 */
export const scheduledFolder = async (
  client: JmapClient,
  accountId: string,
  mailboxes: Mailbox[],
): Promise<string> => {
  const existing = findRole(mailboxes, "scheduled");
  if (existing) return existing.id;
  const sent = findRole(mailboxes, "sent");
  const { list } = await client.call<{ list: { shareWith?: Record<string, unknown> | null }[] }>(
    "Mailbox/get",
    { accountId, ids: sent ? [sent.id] : [], properties: ["shareWith"] },
  );
  const shareWith = list[0]?.shareWith ?? undefined;
  return createMailbox(client, accountId, SCHEDULED_NAME, null, { role: "scheduled", shareWith });
};

/**
 * Wie Stalwart jemandem antwortet, der kein Mitglied des Kontos ist: Eine Vertretung hat das Konto,
 * aber ohne Versand (RFC 8620 §3.6.2, `accountNotSupportedByMethod`).
 */
const NOT_A_MEMBER = new Set(["accountNotSupportedByMethod", "forbidden"]);

/** Die Mails, die nur Kopien im eigenen Postfach sind (jmap/sent-copy.ts): Versendet wird woanders. */
const hasCopy = async (client: JmapClient, accountId: string, ids: string[]): Promise<boolean> => {
  const { list } = await client.call<{ list: { keywords: Record<string, boolean> }[] }>(
    "Email/get",
    { accountId, ids, properties: ["keywords"] },
  );
  return list.some(({ keywords }) =>
    Object.keys(keywords).some((keyword) => keyword.startsWith(COPY_MARK)),
  );
};

/**
 * Stoppt den Versand dieser geplanten Mails, vor dem Löschen. Wirft, wenn eine schon unterwegs ist,
 * wenn sie nur die Kopie einer Mail aus einem anderen Postfach ist, und wenn man den Versand nicht
 * sehen darf (Stalwart antwortet nur Mitgliedern): Sonst ginge eine gelöschte Mail trotzdem raus.
 */
export const stopSending = async (
  client: JmapClient,
  accountId: string,
  ids: string[],
): Promise<void> => {
  if (await hasCopy(client, accountId, ids)) throw new Error(m.mail_scheduled_copy());
  const pending = await client
    .call<{ ids: string[] }>(
      "EmailSubmission/query",
      { accountId, filter: { emailIds: ids, undoStatus: "pending" } },
      USING,
    )
    .catch((error) => {
      throw isJmapError(error) && NOT_A_MEMBER.has(error.type)
        ? new Error(m.mail_scheduled_members())
        : error;
    });
  if (!pending.ids.length) return;
  const result = await client.call<Record<string, unknown>>(
    "EmailSubmission/set",
    {
      accountId,
      update: Object.fromEntries(pending.ids.map((id) => [id, { undoStatus: "canceled" }])),
    },
    USING,
  );
  if (Object.keys((result.notUpdated as object | undefined) ?? {}).length) {
    throw new Error(m.mail_unsend_too_late());
  }
  assertSetOk(result, "Versand");
};
