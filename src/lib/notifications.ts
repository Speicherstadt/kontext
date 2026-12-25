/**
 * What the bell shows and what the device announces, derived from the server's state: unread mail
 * in the inboxes, invitations waiting for an answer, today's next appointments. Nothing is stored
 * on the server; "seen" is only the moment the bell was last opened on this device.
 */
import type { EmailSummary } from "@/model/jmap";

/** Unread mail of the last days counts as new; older unread mail is not news any more. */
export const NEW_MAIL_DAYS = 3;

export type InboxMail = { accountId: string; label: string; email: EmailSummary };

/** Whether a mail came in the last days. */
export const isRecent = ({ receivedAt }: Pick<EmailSummary, "receivedAt">, now: Date): boolean =>
  now.getTime() - Date.parse(receivedAt) <= NEW_MAIL_DAYS * 86_400_000;

export const newMails = (mails: InboxMail[], now: Date): InboxMail[] =>
  mails
    .filter(({ email }) => !email.keywords.$seen && isRecent(email, now))
    .sort((a, b) => Date.parse(b.email.receivedAt) - Date.parse(a.email.receivedAt));

export type Appointment = { key: string; title: string; start: Date; end: Date };

/** Today's appointments that have not ended yet, the next first. */
export const restOfToday = <T extends Appointment>(events: T[], now: Date, today: string): T[] =>
  events
    .filter((event) => event.end > now && dayOf(event.start) === today)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

const berlinDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
const dayOf = (date: Date) => berlinDay.format(date);

/** How many entries arrived since the bell was last opened (`seen`, ms). */
export const unseenCount = (times: Date[], seen: number): number =>
  times.filter((time) => time.getTime() > seen).length;

/** Mails to announce on the device: new since the last look, not announced before, oldest first. */
export const mailsToAnnounce = (
  mails: InboxMail[],
  since: number,
  announced: Set<string>,
): InboxMail[] =>
  mails
    .filter(
      ({ accountId, email }) =>
        Date.parse(email.receivedAt) > since && !announced.has(`${accountId}/${email.id}`),
    )
    .reverse();

/** How many entries wait in each app (keyed by its path), for the badges in the tab bar and rail. */
export type AppBadges = Readonly<Record<string, number>>;

/**
 * Where something new waits, so a push notification can be found again from the tab bar: unread
 * mail (as in "Alle Posteingänge"), invitations to answer, tasks given to me and not yet looked
 * at, unread chat messages.
 */
export const appBadges = ({
  mails,
  invitations,
  newTasks,
  chat,
}: {
  mails: number;
  invitations: number;
  newTasks: number;
  chat: number;
}): AppBadges => ({ "/mail": mails, "/calendar": invitations, "/tasks": newTasks, "/chat": chat });

/** Invitations further ahead stay in the calendar, but do not count on its badge. */
export const BADGE_INVITATION_DAYS = 14;

/** Invitations whose appointment starts within the next two weeks (or already runs). */
export const invitationsSoon = <T extends { start: Date }>(invitations: T[], now: Date): T[] =>
  invitations.filter(
    ({ start }) => start.getTime() - now.getTime() <= BADGE_INVITATION_DAYS * 86_400_000,
  );

/** "Mehr" adds up the badges of the apps under it. */
export const badgeSum = (badges: AppBadges, paths: readonly string[]): number =>
  paths.reduce((sum, path) => sum + (badges[path] ?? 0), 0);
