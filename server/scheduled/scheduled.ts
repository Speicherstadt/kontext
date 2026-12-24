/**
 * „Später senden“: Eine geplante Mail liegt im Ordner „Geplant“ (JMAP-Rolle „scheduled“, IMAP
 * \Scheduled, RFC 9979 §8.2). Stalwart verschickt sie zur Sendezeit selbst, verschiebt sie aber
 * nicht: `onSuccessUpdateEmail` wirkt schon beim Anlegen des Versands (crates/jmap/src/submission/
 * set.rs in Stalwart 1.3.1). Nach dem Versand bringt sie darum Kontext nach „Gesendet“.
 */
import { z } from "zod";
import { copyOrigin } from "../../src/lib/copy-mark";
import { mailPart } from "../../src/lib/mail-id";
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

type Call = UserJmap["call"];
type MailRef = Pick<ScheduledMail, "accountId" | "emailId">;

type Answer = {
  ids?: string[];
  list?: { mailboxIds: Record<string, boolean>; keywords: Record<string, boolean> }[];
  notUpdated?: Record<string, { description?: string }>;
};

/**
 * So lange nach der Sendezeit bleibt die Zeit gemerkt, wenn die Mail nicht in „Geplant“ liegt: Die
 * App merkt sich erst die Zeit und legt die Mail dann ab, dazwischen kann die Sendezeit vorbeigehen.
 */
const FILING_MS = 5 * 60_000;

/**
 * Was aus dem Versand dieser Mail wurde: `none`, wenn es keinen gibt (bei einer Kopie), null, wenn
 * diese Anmeldung ihn nicht sehen darf.
 */
const fateOf = async (
  call: Call,
  { accountId, emailId }: MailRef,
): Promise<"held" | "sent" | "canceled" | "none" | null> => {
  const [pending, final, canceled] = await call<Answer>(
    ["pending", "final", "canceled"].map((undoStatus) => [
      "EmailSubmission/query",
      { accountId, filter: { emailIds: [emailId], undoStatus } },
      undoStatus,
    ]),
    USING,
  );
  if (!pending?.ids) return null;
  if (pending.ids.length) return "held";
  if (final?.ids?.length) return "sent";
  return canceled?.ids?.length ? "canceled" : "none";
};

/**
 * Unter welcher Kennung die Mail jetzt in „Geplant“ liegt, wenn Stalwart ihre Unterhaltung seit dem
 * Planen mit einer anderen zusammengelegt hat (lib/mail-id.ts).
 */
const renamedId = async (call: Call, { accountId, emailId }: MailRef, scheduledId: string) => {
  const filter = { inMailbox: scheduledId };
  const [found] = await call<Answer>([["Email/query", { accountId, filter }, "q"]], USING);
  return found?.ids?.find((id) => mailPart(id) === mailPart(emailId));
};

/** Ordner und Schlüsselwörter einer Mail; undefined, wenn Stalwart sie nicht nennt. */
const lookUp = async (call: Call, { accountId, emailId }: MailRef) => {
  const args = { accountId, ids: [emailId], properties: ["mailboxIds", "keywords"] };
  const [got] = await call<Answer>([["Email/get", args, "e"]], USING);
  return got?.list?.[0];
};

/** Ein Aufruf von Email/set für eine Mail; wirft, wenn Stalwart ihn ablehnt. */
const setEmail = async (call: Call, { accountId, emailId }: MailRef, patch: object) => {
  const update = { [emailId]: patch };
  const [set] = await call<Answer>([["Email/set", { accountId, update }, "u"]], USING);
  const failed = set?.notUpdated?.[emailId];
  if (!set || failed) throw new Error(failed?.description ?? "Email/set");
};

/**
 * Bringt eine Mail, deren Sendezeit vorbei ist, von „Geplant“ nach „Gesendet“. Wurde der Versand
 * gestoppt und die Mail blieb liegen (ein anderes Programm hat ihn abgebrochen), kommt sie zu den
 * Entwürfen. Die Kopie im eigenen Postfach hat keinen Versand; bei ihr zählt der der Mail, von der
 * sie stammt, und ging die nie raus, kommt die Kopie in den Papierkorb. Das Schlüsselwort der Kopie
 * kann auch setzen, wer nur lesen darf: Darum geht der eigene Versand immer vor, und endgültig
 * gelöscht wird nichts.
 */
export const release = async (call: Call, mail: ScheduledMail, now: Date): Promise<Release> => {
  const { accountId, emailId } = mail;
  // Zuerst: Wer kein Mitglied ist, sieht vielleicht „Geplant“ nicht und hielte die Mail für weg.
  const own = await fateOf(call, mail);
  if (!own) return "denied";
  const boxOf = (role: string) => ["Mailbox/query", { accountId, filter: { role } }, role] as const;
  const properties = ["mailboxIds", "keywords"];
  const [scheduled, sent, drafts, trash, got] = await call<Answer>(
    [
      [...boxOf("scheduled")],
      [...boxOf("sent")],
      [...boxOf("drafts")],
      [...boxOf("trash")],
      ["Email/get", { accountId, ids: [emailId], properties }, "e"],
    ],
    USING,
  );
  if (!scheduled?.ids || !got?.list) return "denied";
  const scheduledId = scheduled.ids[0];
  const renamed =
    scheduledId && !got.list[0] ? await renamedId(call, mail, scheduledId) : undefined;
  const current = { accountId, emailId: renamed ?? emailId };
  const email = renamed ? await lookUp(call, current) : got.list[0];
  // Zurückgeholt, gelöscht oder von Hand verschoben – oder noch nicht abgelegt.
  if (!scheduledId || !email?.mailboxIds[scheduledId])
    return now.getTime() - Date.parse(mail.sendAt) < FILING_MS ? "held" : "done";
  const origin = own === "none" ? copyOrigin(email.keywords) : null;
  // Ohne Zugang zum Postfach der Vorlage gilt ihre Kopie als verschickt.
  const fate = origin ? await fateOf(call, origin) : own;
  if (fate === "held") return "held";
  const isCanceled = fate === "canceled";
  const [box, name] = !isCanceled
    ? [sent, "Gesendet"]
    : origin
      ? [trash, "Papierkorb"]
      : [drafts, "Entwürfe"];
  const target = box?.ids?.[0];
  if (!target) throw new Error(`Kein Ordner „${name}“`);
  await setEmail(call, current, {
    [`mailboxIds/${scheduledId}`]: null,
    [`mailboxIds/${target}`]: true,
    ...(isCanceled && !origin && { "keywords/$draft": true }),
  });
  return "done";
};
