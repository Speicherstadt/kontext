/**
 * Der Ordner „Geplant“ (JMAP-Rolle „scheduled“, IMAP \Scheduled, RFC 9979 §8.2) und der Versand
 * seiner Mails. Stalwart hält eine geplante Mail als `EmailSubmission` (RFC 8621 §7), getrennt von der
 * Mail selbst: Wer sie löscht, muss zuerst den Versand stoppen.
 */
import { copyOrigin } from "@/lib/copy-mark";
import { findRole } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { SCHEDULED_NAME } from "../../server/scheduled/scheduled";
import { CAPABILITIES, isJmapError, type JmapClient } from "./client";
import { createMailbox } from "./mail-change";
import { cancelSubmissions } from "./submissions";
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
  // Stalwart lehnt zwei Ordner gleichen Namens ab (crates/jmap/src/mailbox/set.rs).
  const taken = mailboxes.some(
    ({ name, parentId }) => !parentId && name.toLowerCase() === SCHEDULED_NAME.toLowerCase(),
  );
  const name = taken ? `${SCHEDULED_NAME} (Kontext)` : SCHEDULED_NAME;
  return createMailbox(client, accountId, name, null, { role: "scheduled", shareWith });
};

/**
 * Wie Stalwart jemandem antwortet, der kein Mitglied des Kontos ist: Eine Vertretung hat das Konto,
 * aber ohne Versand (RFC 8620 §3.6.2, `accountNotSupportedByMethod`).
 */
const NOT_A_MEMBER = new Set(["accountNotSupportedByMethod", "forbidden"]);

/** Ob der Server den Versand verweigert, weil man kein Mitglied des Kontos ist. */
export const isNotMember = (error: unknown): boolean =>
  isJmapError(error) && NOT_A_MEMBER.has(error.type);

/** Die Mails, die nur Kopien im eigenen Postfach sind (jmap/sent-copy.ts): Versendet wird woanders. */
const hasCopy = async (client: JmapClient, accountId: string, ids: string[]): Promise<boolean> => {
  const { list } = await client.call<{ list: { keywords: Record<string, boolean> }[] }>(
    "Email/get",
    { accountId, ids, properties: ["keywords"] },
  );
  return list.some(({ keywords }) => copyOrigin(keywords));
};

type Submission = { id: string; emailId: string; undoStatus: string };

/**
 * Alle Versände dieser Mails, je mit der Kennung aus `emailIds`; wirft verständlich, wenn man sie
 * nicht sehen darf. Nach dem Zusammenlegen zweier Unterhaltungen nennt der Versand die Mail noch bei
 * der alten Kennung, die Suche findet ihn aber unter der neuen (Stalwart,
 * crates/jmap/src/submission/query.rs und get.rs): Dann sagt nur die Suche je Mail, wozu er gehört.
 */
const submissionsOf = async (
  client: JmapClient,
  accountId: string,
  emailIds: string[],
): Promise<Submission[]> => {
  const query = { accountId, filter: { emailIds } };
  const { ids } = await client
    .call<{ ids: string[] }>("EmailSubmission/query", query, USING)
    .catch((error) => {
      throw isNotMember(error) ? new Error(m.mail_scheduled_members()) : error;
    });
  if (!ids.length) return [];
  const get = { accountId, ids, properties: ["emailId", "undoStatus"] };
  const { list } = await client.call<{ list: Submission[] }>("EmailSubmission/get", get, USING);
  if (list.every(({ emailId }) => emailIds.includes(emailId))) return list;
  if (emailIds.length === 1) return list.map((found) => ({ ...found, emailId: emailIds[0]! }));
  return (await Promise.all(emailIds.map((id) => submissionsOf(client, accountId, [id])))).flat();
};

/**
 * Stoppt den Versand dieser geplanten Mails, zum Löschen, und nennt, welche nun nicht mehr rausgehen
 * (`stopped`) und welche schon unterwegs oder raus sind (`late`). Mit `patch` ändert der Server jede
 * gestoppte Mail gleich mit (submissions.ts); `unchanged` sind die gestoppten, die er nicht
 * mitgeändert hat und die darum noch zu ändern sind. Wirft, wenn eine nur die Kopie einer Mail aus
 * einem anderen Postfach ist, und wenn man den Versand nicht sehen darf (Stalwart antwortet nur
 * Mitgliedern): Sonst ginge eine gelöschte Mail trotzdem raus.
 */
export const stopSending = async (
  client: JmapClient,
  accountId: string,
  ids: string[],
  patch?: Record<string, unknown>,
): Promise<{ stopped: string[]; late: string[]; unchanged: string[] }> => {
  const submissions = await submissionsOf(client, accountId, ids);
  // Das Schlüsselwort der Kopie kann auch setzen, wer nur lesen darf: Hat die Mail einen eigenen
  // Versand, zählt der.
  const without = ids.filter((id) => !submissions.some(({ emailId }) => emailId === id));
  if (without.length && (await hasCopy(client, accountId, without)))
    throw new Error(m.mail_scheduled_copy());
  const pending = submissions.filter(({ undoStatus }) => undoStatus === "pending");
  const { canceled, changed } = pending.length
    ? await cancelSubmissions(
        client,
        accountId,
        pending.map(({ id }) => id),
        patch,
      )
    : { canceled: {}, changed: {} };
  const refused = Object.keys(canceled.notUpdated ?? {});
  const isLate = (id: string) =>
    submissions.some(
      (submission) =>
        submission.emailId === id &&
        (submission.undoStatus === "final" || refused.includes(submission.id)),
    );
  const stopped = ids.filter((id) => !isLate(id));
  // Eine zusammengelegte Mail ändert der Server nicht mit: Er sucht sie unter der alten Kennung.
  const moved = Object.keys(changed.updated ?? {});
  return {
    stopped,
    late: ids.filter(isLate),
    unchanged: stopped.filter((id) => !moved.includes(id)),
  };
};
