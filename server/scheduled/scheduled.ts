/**
 * „Später senden“: Eine geplante Mail liegt im Ordner „Geplant“ (JMAP-Rolle „scheduled“, IMAP
 * \Scheduled, RFC 9979 §8.2). Stalwart verschickt sie zur Sendezeit selbst, verschiebt sie aber
 * nicht: `onSuccessUpdateEmail` wirkt schon beim Anlegen des Versands (crates/jmap/src/submission/
 * set.rs in Stalwart 1.3.1). Nach dem Versand bringt sie darum Kontext nach „Gesendet“.
 */
import { z } from "zod";
import type { UserJmap } from "../external/user-jmap";

export type ScheduledMail = {
  accountId: string;
  emailId: string;
  /** Sendezeit (ISO). */
  sendAt: string;
};

/** Der Name des Ordners, wenn Kontext ihn anlegt (die App zeigt ihn nach seiner Rolle). */
export const SCHEDULED_NAME = "Geplant";

const MONTH_MS = 31 * 86_400_000;

export const scheduledSchema = z.object({
  accountId: z.string().min(1).max(64),
  emailId: z.string().min(1).max(64),
  sendAt: z.iso.datetime(),
});

/** In der Zukunft und nicht weiter, als Stalwart überhaupt ankündigt (30 Tage, `maxDelayedSend`). */
export const validSendAt = (sendAt: Date, now: Date): boolean =>
  sendAt.getTime() > now.getTime() && sendAt.getTime() < now.getTime() + MONTH_MS;

export const USING = [
  "urn:ietf:params:jmap:core",
  "urn:ietf:params:jmap:mail",
  "urn:ietf:params:jmap:submission",
];

/**
 * `done`: erledigt, die Zeit wird vergessen. `held`: Stalwart hält oder wiederholt sie noch.
 * `denied`: Diese Anmeldung sieht den Versand nicht (nur Mitglieder des Kontos, `assert_is_member`).
 */
export type Release = "done" | "held" | "denied";

type Answer = {
  ids?: string[];
  list?: { mailboxIds: Record<string, boolean> }[];
  notUpdated?: Record<string, { description?: string }>;
};

/** Bringt eine Mail, deren Sendezeit vorbei ist, von „Geplant“ nach „Gesendet“. */
export const release = async (
  call: UserJmap["call"],
  { accountId, emailId }: Pick<ScheduledMail, "accountId" | "emailId">,
): Promise<Release> => {
  const [scheduled, sent, got, pending] = await call<Answer>(
    [
      ["Mailbox/query", { accountId, filter: { role: "scheduled" } }, "p"],
      ["Mailbox/query", { accountId, filter: { role: "sent" } }, "s"],
      ["Email/get", { accountId, ids: [emailId], properties: ["mailboxIds"] }, "e"],
      [
        "EmailSubmission/query",
        { accountId, filter: { emailIds: [emailId], undoStatus: "pending" } },
        "q",
      ],
    ],
    USING,
  );
  if (!scheduled?.ids || !got?.list || !pending?.ids) return "denied";
  const scheduledId = scheduled.ids[0];
  // Zurückgeholt, gelöscht oder von Hand verschoben: Es gibt nichts zu tun.
  if (!scheduledId || !got.list[0]?.mailboxIds[scheduledId]) return "done";
  if (pending.ids.length) return "held";
  const sentId = sent?.ids?.[0];
  if (!sentId) throw new Error("Kein Ordner „Gesendet“");
  const patch = { [`mailboxIds/${scheduledId}`]: null, [`mailboxIds/${sentId}`]: true };
  const [set] = await call<Answer>(
    [["Email/set", { accountId, update: { [emailId]: patch } }, "u"]],
    USING,
  );
  const failed = set?.notUpdated?.[emailId];
  if (!set || failed) throw new Error(failed?.description ?? "Email/set");
  return "done";
};
