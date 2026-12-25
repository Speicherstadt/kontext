/**
 * Welche Mails einer Unterhaltung im gemeinsamen Postfach überfällig sind (open-deadline.ts):
 * offen im Posteingang, länger als die Frist, und von einem Menschen. Die Marke in der App und die
 * Erinnerung des Servers (server/overdue) fragen hier, damit beide dasselbe sagen. Rein.
 */
import type { EmailSummary } from "@/model/jmap";
import { assignmentOf } from "./assignment";

/**
 * Woran eine Mail als automatisch oder Rundschreiben zu erkennen ist: RFC 3834 §5, das alte
 * `Precedence`, RFC 2919 und RFC 2369. Dessen Felder gibt es nicht als Text (RFC 8621 §4.1.2.2).
 */
export const AUTOMATIC_HEADERS = [
  "header:Auto-Submitted:asText",
  "header:Precedence:asText",
  "header:List-Id:asText",
  "header:List-Unsubscribe:asURLs",
] as const;

export type OverdueMail = Pick<
  EmailSummary,
  "id" | "mailboxIds" | "keywords" | "receivedAt" | "metadata" | (typeof AUTOMATIC_HEADERS)[number]
>;

const NOT_PERSONAL = ["bulk", "list", "junk", "auto_reply"];

export const isAutomatic = (mail: Pick<OverdueMail, (typeof AUTOMATIC_HEADERS)[number]>) => {
  const submitted = mail["header:Auto-Submitted:asText"]?.split(";")[0]?.trim().toLowerCase();
  const precedence = mail["header:Precedence:asText"]?.trim().toLowerCase() ?? "";
  return (
    Boolean(submitted && submitted !== "no") ||
    NOT_PERSONAL.includes(precedence) ||
    Boolean(mail["header:List-Id:asText"] || mail["header:List-Unsubscribe:asURLs"]?.length)
  );
};

/** Die Ids der beiden Ordner, auf die es ankommt. */
export type OverdueFolders = { inbox: string | undefined; sent: string | undefined };

/** `before`: die Grenze der Frist (`overdueBefore`). */
export const overdueIn = <T extends OverdueMail>(
  thread: T[],
  { inbox, sent }: OverdueFolders,
  before: Date,
): T[] => {
  const isSent = (mail: T) => Boolean(sent && mail.mailboxIds[sent]);
  // Beantwortet oder erledigt gilt auch für das, was davor kam: Wer auf die Nachfrage antwortet,
  // hat die erste Mail nicht liegen lassen.
  const settledAt = Math.max(
    ...thread
      .filter((mail) => mail.keywords.$answered || assignmentOf(mail).done || isSent(mail))
      .map((mail) => Date.parse(mail.receivedAt)),
  );
  return thread.filter(
    (mail) =>
      Boolean(inbox && mail.mailboxIds[inbox]) &&
      !mail.keywords.$draft &&
      Date.parse(mail.receivedAt) < before.getTime() &&
      Date.parse(mail.receivedAt) > settledAt &&
      !isAutomatic(mail),
  );
};
