/**
 * Was der Lesebereich von einer Mail zeigt, allein (message-view.tsx) oder als Karte ihrer
 * Unterhaltung (mail-card.tsx): die Absenderzeile, was das Team damit getan hat, die Hinweise über
 * dem Text, den Text selbst; und das Markieren als gelesen.
 */
import { Link } from "@tanstack/react-router";
import { ChevronDown, ListChecks, Users } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useRestored } from "@/components/restored-place";
import { Avatar } from "@/components/ui/avatar";
import { displayBody, isUnread } from "@/jmap/mail";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { categoriesOn } from "@/lib/categories";
import { isStatusPart } from "@/lib/dsn";
import { displayName, formatAddressList, readingDate } from "@/lib/format";
import { mailboxNotice } from "@/lib/mail-accounts";
import { isInlineInvitation } from "@/lib/mail-invitation";
import { mailboxRights } from "@/lib/mailboxes";
import { addressBadge } from "@/lib/own-addresses";
import { pgpKind } from "@/lib/pgp-mail";
import { readingOffline } from "@/lib/reading-offline";
import { signedOverEncrypted, smimeKind } from "@/lib/smime";
import { tasksOfMail } from "@/lib/tasks";
import { useEmailActions } from "@/mail-core/actions";
import { useFirstContact } from "@/mail-core/first-contact";
import { useBadgeAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { CategoryChips } from "../categories/category-chips";
import { useCategories } from "../categories/queries";
import { DiscussedNotice } from "../chat/discussed-notice";
import { AutocryptCollector } from "../pgp/autocrypt";
import { EncryptedMail, SignedNote } from "../pgp/pgp-mail";
import { SmimeMail, SmimeSignedNote } from "../smime/smime-mail";
import { RESURFACED } from "../snooze/queries";
import { SnoozeNotice } from "../snooze/snooze-notice";
import { useStatusLabel, useTasks } from "../tasks/queries";
import { AssignmentChip } from "./assignment";
import { Attachments } from "./attachments";
import { DeliveryReportCard, DeliveryReportsReceived } from "./delivery-reports";
import { InvitationBar } from "./invitation-bar";
import { MailBody } from "./mail-body";
import { SenderWarnings } from "./message-details";
import { AddressedBadge } from "./message-row-parts";
import { MailNotes } from "./notes";
import { OverdueNote } from "./overdue";
import { type useEmail, useMailAccounts } from "./queries";
import { ReadersNote } from "./readers";
import { ReceiptRequest, ReceiptsReceived } from "./receipts";
import { ScheduledNotice } from "./scheduled-notice";
import { SenderMarks } from "./sender-marks";
import { useSenderPicture } from "./sender-picture";
import { SpamAiNote } from "./spam-ai-note";
import { TransportNote } from "./transport-note";
import { UnsubscribeButton } from "./unsubscribe";

export type Detail = NonNullable<ReturnType<typeof useEmail>["data"]>;

const NO_COPIES: readonly EmailSummary[] = [];

/** Was hier schon gelesen offen war. Nur im Arbeitsspeicher, wie die gemerkten Stellen der Apps. */
const onceRead = new Set<string>();

/**
 * Öffnen markiert eine Mail gelesen, mit ihren ungelesenen Kopien in anderen Ordnern (eine Karte
 * zeigt eine davon), jede einmal, wenn das Postfach es erlaubt. Wer sie danach als ungelesen
 * markiert, behält sie ungelesen, auch wenn sie beim Öffnen schon gelesen war und auch nach dem
 * Zurückwechseln aus einer anderen App.
 */
export const useMarkRead = (
  accountId: string,
  mailbox: Mailbox,
  email: Detail | null | undefined,
  {
    loading,
    copies = NO_COPIES,
    copiesLoading = false,
  }: {
    /** Der Stand der Mail kommt aus dem Cache und wird gerade neu geholt. */
    loading: boolean;
    copies?: readonly EmailSummary[];
    /** Ebenso für die Kopien; sie kommen aus dem Thread. */
    copiesLoading?: boolean;
  },
) => {
  const actions = useEmailActions(accountId);
  // Was von der offenen Mail schon gelesen ist oder war, mit Konto: IDs gelten nur darin (RFC 8620 §1.2).
  const read = useRef<{ open: string; keys: ReadonlySet<string> } | null>(null);
  // Ohne Netz erst, wenn es wieder da ist: Solange bleibt sie ungelesen, wie auf dem Server.
  const reading = readingOffline.use();
  const canMarkSeen = mailboxRights(mailbox).canMarkSeen && !reading;
  const restored = useRestored();
  // Ohne Netz gelesen, steht der Stand noch vom Gerät da, bis das Neuladen danach beginnt.
  const fromDevice = useRef({ mail: false, copies: false });
  useEffect(() => {
    fromDevice.current = {
      mail: reading || (fromDevice.current.mail && !loading),
      copies: reading || (fromDevice.current.copies && !copiesLoading),
    };
    if (!email) {
      read.current = null;
      return;
    }
    const keyOf = (mail: EmailSummary) => `${accountId}/${mail.id}`;
    const open = keyOf(email);
    const mails = [email, ...copies];
    // Beim Zurückwechseln wieder aufgegangen und schon einmal gelesen: Jetzt ungelesen, hat sie
    // jemand so markiert. Die Ref merkt es, auch ohne Netz, denn `restored` endet, bevor man die
    // Mail verlässt: Die Adresse nennt dann schon die nächste Seite.
    const wasRead = new Set([
      ...(read.current?.open === open ? read.current.keys : []),
      ...(restored ? mails.map(keyOf).filter((key) => onceRead.has(key)) : []),
    ]);
    read.current = { open, keys: wasRead };
    if (!canMarkSeen) return;
    const unread = mails.filter((mail) => isUnread(mail) && !wasRead.has(keyOf(mail)));
    // „Gelesen“ aus dem Cache gilt erst, wenn der Server es bestätigt: Anderswo kann sie inzwischen
    // wieder ungelesen sein, und dann liest man sie jetzt.
    const unconfirmed = (mail: EmailSummary) =>
      mail === email
        ? loading || fromDevice.current.mail
        : copiesLoading || fromDevice.current.copies;
    const known = mails.filter((mail) => isUnread(mail) || !unconfirmed(mail)).map(keyOf);
    read.current = { open, keys: new Set([...wasRead, ...known]) };
    for (const key of read.current.keys) onceRead.add(key);
    if (unread.length > 0) {
      void actions.setSeen(
        unread.map((mail) => mail.id),
        true,
      );
      // Read, a mail back from Wiedervorlage takes its place by date again.
      if (email.keywords[RESURFACED]) {
        void actions.setCategory([email.id], RESURFACED, false).catch(() => undefined);
      }
    }
  }, [accountId, canMarkSeen, reading, email, copies, loading, copiesLoading, actions, restored]);
};

export type View = { accountId: string; mailbox: Mailbox; email: Detail };
export type DetailsToggle = { showDetails: boolean; toggleDetails: () => void };

/**
 * The own address the mail went to, as in the list: only another than the main one, also one that
 * only Delivered-To names (Bcc, a list).
 */
const OwnAddressBadge = ({ accountId, email }: { accountId: string; email: Detail }) => {
  const address = addressBadge(email, useBadgeAddresses()(accountId));
  return address ? <AddressedBadge address={address} /> : null;
};

/**
 * Der Absender mit Bild, die Empfänger, „Details“ und die Hinweise, wie sie kam. Eine Karte
 * (mail-card.tsx) setzt ihre Markierungen hinter den Namen und ihre Aktionen über das Datum.
 */
export const SenderLine = ({
  accountId,
  mailbox,
  email,
  showDetails,
  toggleDetails,
  marks,
  actions,
}: View & DetailsToggle & { marks?: ReactNode; actions?: ReactNode }) => {
  const picture = useSenderPicture(email, email.from?.[0]);
  const firstContact = useFirstContact(accountId, email);
  return (
    // Das Datum weicht, wo die Karte schmal ist: Sonst stünde es über den Marken.
    <div className="@container flex items-center gap-3">
      <Avatar name={displayName(email.from?.[0])} {...picture} size={38} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 pointer-coarse:mb-1 pointer-coarse:gap-y-2">
          <span className="truncate font-medium">{displayName(email.from?.[0])}</span>
          <SenderMarks
            from={email.from?.[0]}
            authenticationResults={email.authenticationResults}
            firstContact={firstContact}
          />
          {marks}
        </span>
        <span className="truncate text-[13px] text-muted">
          {email.from?.[0]?.email} → {formatAddressList(email.to)}
          {email.cc?.length ? `, Cc: ${formatAddressList(email.cc)}` : ""}
        </span>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3">
          {/* Eigene Zeile beim Umbruch: neben den Empfängern engte es den Absender ein. */}
          <OwnAddressBadge accountId={accountId} email={email} />
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={toggleDetails}
            className="tap-area flex items-center gap-1 whitespace-nowrap text-[12px] text-muted hover:text-fg"
          >
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={showDetails ? "rotate-180" : undefined}
            />
            {showDetails ? m.mail_details_hide() : m.mail_details_show()}
          </button>
          <TransportNote received={email.received} />
          <SpamAiNote headers={email.headers} />
          <UnsubscribeButton accountId={accountId} mailboxId={mailbox.id} email={email} />
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-col items-end gap-1 self-start">
          {actions}
          <span className="hidden text-[12px] text-muted @[28rem]:block">
            {readingDate(email.receivedAt)}
          </span>
        </div>
      ) : (
        <span className="hidden shrink-0 text-[13px] text-muted @[28rem]:block">
          {readingDate(email.receivedAt)}
        </span>
      )}
    </div>
  );
};

/** The attachments to list: not pictures in the text, invitations or a delivery report's status. */
export const listedAttachments = (email: Detail) =>
  email.attachments.filter(
    (part) =>
      (!part.cid || part.disposition === "attachment") &&
      !isInlineInvitation(part) &&
      // A delivery report's status is shown as the report (DeliveryReportCard).
      !isStatusPart(part),
  );

/** The body: decrypted, an S/MIME wrapper, or the text with its signature notes and attachments. */
export const MailContent = ({
  accountId,
  email,
  attachments,
}: {
  accountId: string;
  email: Detail;
  attachments: ReturnType<typeof listedAttachments>;
}) => {
  const pgp = pgpKind(email.contentType, displayBody(email).value);
  const smime = signedOverEncrypted(email) ? "encrypted" : smimeKind(email.contentType);
  // Signed with the content inside (not beside) the signature: no body of its own.
  const smimeWrapped =
    smime === "encrypted" ||
    (smime === "signed" && !/multipart\/signed/i.test(email.contentType ?? ""));
  // Stalwart writes Authentication-Results only for mail from the internet (sender-check.ts), on
  // the outside, also of a mail it encrypts at rest; headers inside count not.
  const fromOutside = Boolean(email.authenticationResults?.[0]);
  if (pgp === "encrypted")
    return <EncryptedMail accountId={accountId} email={email} fromOutside={fromOutside} />;
  if (smimeWrapped)
    return (
      <SmimeMail
        accountId={accountId}
        email={email}
        encrypted={smime === "encrypted"}
        fromOutside={fromOutside}
      />
    );
  return (
    <>
      {pgp === "signed" ? <SignedNote accountId={accountId} email={email} /> : null}
      {smime === "signed" ? <SmimeSignedNote accountId={accountId} email={email} /> : null}
      <MailBody accountId={accountId} email={email} />
      <Attachments
        accountId={accountId}
        parts={attachments}
        subject={email.subject}
        fromOutside={fromOutside}
      />
    </>
  );
};

/** Notes above the body: scheduled, Wiedervorlage, warnings, invitation, receipts and reports. */
export const MailNotices = ({ accountId, mailbox, email }: View) => (
  <>
    <ScheduledNotice accountId={accountId} email={email} />
    {mailbox.role === "snoozed" ? (
      <SnoozeNotice
        accountId={accountId}
        emailId={email.id}
        canChange={mailboxRights(mailbox).canRemove}
      />
    ) : null}
    <SenderWarnings accountId={accountId} email={email} />
    <InvitationBar accountId={accountId} email={email} />
    <AutocryptCollector email={email} />
    {mailbox.role === "sent" ? (
      <>
        <ReceiptsReceived accountId={accountId} email={email} />
        <DeliveryReportsReceived accountId={accountId} email={email} />
      </>
    ) : (
      <ReceiptRequest accountId={accountId} email={email} />
    )}
    <DeliveryReportCard accountId={accountId} email={email} />
  </>
);

/** The tasks made from the mail, each linking to it, with its status. */
const MailTasks = ({ email }: { email: Detail }) => {
  const { tasks } = useTasks();
  const statusLabel = useStatusLabel();
  return tasksOfMail(tasks, email.id, email.threadId).map((task) => (
    <Link
      key={task.id}
      to="/tasks"
      search={{ task: task.id }}
      className="-mt-1 flex items-center gap-2 self-start rounded-lg border border-border px-2.5 py-1.5 text-[13px] text-fg no-underline hover:bg-hover"
    >
      <ListChecks size={14} className="text-accent" aria-hidden="true" />
      <span className={task.status === "done" ? "text-muted line-through" : undefined}>
        {m.tasks_on_mail_open({ title: task.title })}
      </span>
      <span className="rounded-md bg-subtle px-1.5 text-[11px] font-medium text-muted">
        {statusLabel(task)}
      </span>
    </Link>
  ));
};

/** In a shared mailbox, which one it is: the mails here are the team's; and who is at this one. */
export const SharedMailboxNote = ({ accountId, email }: { accountId: string; email: Detail }) => {
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const notice = account ? mailboxNotice(account) : undefined;
  return notice && account ? (
    <div className="flex max-w-full flex-wrap items-center gap-1.5 self-start">
      <p
        title={m.mail_shared_mailbox_hint({ address: account.name })}
        className="m-0 flex max-w-full min-w-0 items-center gap-1.5 rounded-md bg-subtle px-2 py-1 text-[12px] text-muted"
      >
        <Users size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{notice}</span>
      </p>
      <ReadersNote accountId={accountId} email={email} />
    </div>
  ) : null;
};

/** What the team did with the mail: assigned, notes, tasks, discussed in the chat, categories. */
export const MailMeta = ({ accountId, email }: { accountId: string; email: Detail }) => {
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const categories = categoriesOn(email.keywords, useCategories(accountId));
  return (
    <>
      {account && !account.isPersonal ? <AssignmentChip email={email} /> : null}
      <OverdueNote accountId={accountId} email={email} />
      <MailNotes accountId={accountId} email={email} />
      <MailTasks email={email} />
      <DiscussedNotice emailId={email.id} threadId={email.threadId ?? null} />
      {categories.length ? (
        <div className="-mt-1 flex flex-wrap gap-1">
          <CategoryChips categories={categories} />
        </div>
      ) : null}
    </>
  );
};
