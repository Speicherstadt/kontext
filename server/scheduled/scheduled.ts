/**
 * „Später senden“: Eine geplante Mail liegt im Ordner „Geplant“ (JMAP-Rolle „scheduled“, IMAP
 * \Scheduled, RFC 9979 §8.2). Stalwart verschickt sie zur Sendezeit selbst, verschiebt sie aber
 * nicht: `onSuccessUpdateEmail` wirkt schon beim Anlegen des Versands (crates/jmap/src/submission/
 * set.rs in Stalwart 1.3.1). Nach dem Versand bringt sie darum Kontext nach „Gesendet“.
 */
import { z } from "zod";
import { copyOrigin } from "../../src/lib/copy-mark";
import { isStalwartId, lastingId } from "../../src/lib/mail-id";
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

type Email = {
  id: string;
  mailboxIds: Record<string, boolean>;
  keywords: Record<string, boolean>;
};

type Answer = {
  ids?: string[];
  /** Die Grenze des Servers, wenn sie kleiner ist als die verlangte (RFC 8620 §5.5). */
  limit?: number;
  list?: Email[];
  notUpdated?: Record<string, { description?: string }>;
};

/**
 * So lange nach der Sendezeit bleibt die Zeit gemerkt, wenn die Mail nicht in „Geplant“ liegt: Die
 * App merkt sich erst die Zeit und legt die Mail dann ab, dazwischen kann die Sendezeit vorbeigehen.
 */
const FILING_MS = 5 * 60_000;

const PROPERTIES = ["mailboxIds", "keywords"];

/** So viele Mails auf einmal; Stalwart gibt höchstens 500 her (`maxObjectsInGet`). */
const PAGE = 100;

/**
 * Sucht eine Mail in „Geplant“, die es unter ihrer gemerkten Kennung nicht mehr gibt: Hat Stalwart
 * ihre Unterhaltung mit einer anderen zusammengelegt, hat sie eine neue (src/lib/mail-id.ts). Weiter
 * geht es ab der letzten Mail (`anchor`), nicht ab einer Stelle: Wandert dazwischen eine Mail
 * hinaus, würde sonst eine übersprungen. Wirft bei einem Fehler, damit die Zeit gemerkt bleibt.
 */
const findMerged = async (
  call: Call,
  mail: MailRef,
  scheduledId: string,
  anchor?: string,
): Promise<Email | undefined> => {
  const { accountId, emailId } = mail;
  if (!isStalwartId(emailId)) return undefined;
  const filter = { inMailbox: scheduledId };
  const from = anchor && { anchor, anchorOffset: 1 };
  const ids = { resultOf: "q", name: "Email/query", path: "/ids" };
  const [page, got] = await call<Answer>(
    [
      ["Email/query", { accountId, filter, limit: PAGE, ...from }, "q"],
      ["Email/get", { accountId, "#ids": ids, properties: PROPERTIES }, "e"],
    ],
    USING,
  );
  if (!page?.ids || !got?.list) throw new Error("„Geplant“ nicht lesbar");
  const found = got.list.find(({ id }) => lastingId(id) === lastingId(emailId));
  const isLast = page.ids.length < (page.limit ?? PAGE);
  return found || isLast ? found : findMerged(call, mail, scheduledId, page.ids.at(-1));
};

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
  const [scheduled, sent, drafts, trash, got] = await call<Answer>(
    [
      [...boxOf("scheduled")],
      [...boxOf("sent")],
      [...boxOf("drafts")],
      [...boxOf("trash")],
      ["Email/get", { accountId, ids: [emailId], properties: PROPERTIES }, "e"],
    ],
    USING,
  );
  if (!scheduled?.ids || !got?.list) return "denied";
  const scheduledId = scheduled.ids[0];
  const merged =
    scheduledId && !got.list.length ? await findMerged(call, mail, scheduledId) : undefined;
  const email = got.list[0] ?? merged;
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
  await setEmail(call, merged ? { accountId, emailId: merged.id } : mail, {
    [`mailboxIds/${scheduledId}`]: null,
    [`mailboxIds/${target}`]: true,
    ...(isCanceled && !origin && { "keywords/$draft": true }),
  });
  return "done";
};
