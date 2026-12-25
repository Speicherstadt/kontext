/**
 * Wiedervorlage: a mail put away until a time waits in the account's snoozed folder (JMAP role
 * "snoozed", IMAP \Snoozed) and comes back to the inbox then – unread, and marked, so the inbox
 * shows it on top ("Wieder vorgelegt") although it arrived long ago.
 */
import { z } from "zod";
import { findMerged } from "../merged-mail";

export type Snooze = {
  accountId: string;
  emailId: string;
  /** ISO time it comes back. */
  until: string;
  /** Personal account id of who put it away. */
  by: string;
  /** A sent mail that comes to the inbox only if nobody answered it (follow-up.ts). */
  noReply?: boolean;
};

/** The keyword of a mail that came back. Category keywords have no dot, so none can clash. */
export const RESURFACED = "kontext.resurfaced";

/** The folder's name when Kontext creates it (shown in German by its role anyway). */
export const SNOOZED_NAME = "Wiedervorlage";

const YEAR_MS = 366 * 86_400_000;

export const snoozeSchema = z.object({
  accountId: z.string().min(1).max(64),
  emailIds: z.array(z.string().min(1).max(64)).min(1).max(500),
  until: z.iso.datetime(),
  /** "Erinnern, wenn keine Antwort kommt", set right after sending. */
  noReply: z.boolean().optional(),
});

export const unsnoozeSchema = snoozeSchema.omit({ until: true, noReply: true });

/** Ahead, but within a year. */
export const validUntil = (until: Date, now: Date): boolean =>
  until.getTime() > now.getTime() && until.getTime() < now.getTime() + YEAR_MS;

/** JMAP calls in one account; a method error answers undefined. */
export type Call = <T>(calls: unknown[]) => Promise<(T | undefined)[]>;

/**
 * Whether this sign-in sees every mail there may be in the folder with that role. Stalwart shows a
 * folder only to those with rights on it, so a missing one may just be hidden from a deputy.
 */
export type Sees = (role: string) => Promise<boolean>;

/** Der Fehler, wenn diese Anmeldung zu wenig sieht: Die nächste oder eine spätere entscheidet. */
export const UNDECIDED = "Mit dieser Anmeldung nicht zu entscheiden";

/** Throws `UNDECIDED` unless a mail not found in these folders is certainly not there. */
export const assertSees = async (sees: Sees | undefined, roles: string[]): Promise<void> => {
  const seen = await Promise.all(roles.map((role) => sees?.(role) ?? true));
  if (!seen.every(Boolean)) throw new Error(UNDECIDED);
};

export type WokenMail = {
  /** Its id now; a merged conversation gives it a new one (src/lib/mail-id.ts). */
  id: string;
  subject: string | null;
  from: { name: string | null; email: string }[];
};

const PROPERTIES = ["mailboxIds", "subject", "from"];

/**
 * Brings one mail back to the inbox. Null when there is nothing to bring back: the mail is gone,
 * or no longer in the snoozed folder (someone moved it on, by hand or in another app). Throws when
 * the server left one of these questions open or this sign-in does not see enough to answer them,
 * so its time is kept.
 */
export const wake = async (
  call: Call,
  snooze: Snooze,
  /** Left out: everything (the demo). */
  sees?: Sees,
): Promise<WokenMail | null> => {
  const { accountId, emailId } = snooze;
  type Found = WokenMail & { mailboxIds: Record<string, boolean> };
  const [inbox, snoozed, got] = await call<{ ids?: string[]; list?: Found[] }>([
    ["Mailbox/query", { accountId, filter: { role: "inbox" } }, "i"],
    ["Mailbox/query", { accountId, filter: { role: "snoozed" } }, "s"],
    ["Email/get", { accountId, ids: [emailId], properties: PROPERTIES }, "e"],
  ]);
  const inboxId = inbox?.ids?.[0];
  const snoozedId = snoozed?.ids?.[0];
  if (!inboxId) throw new Error("Kein Posteingang");
  if (!snoozed?.ids || !got?.list) throw new Error("Postfach nicht lesbar");
  const mail =
    got.list[0] ??
    (snoozedId
      ? await findMerged<Found>(call, snooze, { inMailbox: snoozedId }, PROPERTIES)
      : undefined);
  if (!snoozedId || !mail?.mailboxIds[snoozedId]) {
    await assertSees(sees, ["snoozed"]);
    return null;
  }
  const [set] = await call<{ notUpdated?: Record<string, { description?: string }> }>([
    [
      "Email/set",
      {
        accountId,
        update: {
          [mail.id]: {
            [`mailboxIds/${snoozedId}`]: null,
            [`mailboxIds/${inboxId}`]: true,
            "keywords/$seen": null,
            [`keywords/${RESURFACED}`]: true,
          },
        },
      },
      "u",
    ],
  ]);
  const failed = set?.notUpdated?.[mail.id];
  if (!set || failed) throw new Error(failed?.description ?? "Email/set");
  return { id: mail.id, subject: mail.subject, from: mail.from ?? [] };
};
