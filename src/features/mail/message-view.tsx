/** The reading pane: toolbar, header, sender check, body, attachments and the reply buttons. */
import { Link } from "@tanstack/react-router";
import { ChevronDown, ListChecks, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/components/use-media-query";
import { useShortcuts } from "@/components/use-shortcuts";
import { displayBody, isUnread } from "@/jmap/mail";
import type { Mailbox } from "@/jmap/types";
import { categoriesOn } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { isStatusPart } from "@/lib/dsn";
import { displayName, formatAddressList, readingDate } from "@/lib/format";
import { mailboxNotice } from "@/lib/mail-accounts";
import { isInlineInvitation } from "@/lib/mail-invitation";
import { mailboxRights } from "@/lib/mailboxes";
import { addressBadge } from "@/lib/own-addresses";
import { pgpKind } from "@/lib/pgp-mail";
import { mailSenderKey } from "@/lib/photo";
import { replyTarget, shortAddress } from "@/lib/reply-target";
import { signedOverEncrypted, smimeKind } from "@/lib/smime";
import { tasksOfMail } from "@/lib/tasks";
import { useEmailActions } from "@/mail-core/actions";
import { useShownSubject } from "@/mail-core/opened-mails";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { CategoryChips } from "../categories/category-chips";
import { useCategories } from "../categories/queries";
import { DiscussedNotice } from "../chat/discussed-notice";
import { AutocryptCollector } from "../pgp/autocrypt";
import { EncryptedMail, SignedNote } from "../pgp/pgp-mail";
import { usePhotoOf } from "../photos/queries";
import { SmimeMail, SmimeSignedNote } from "../smime/smime-mail";
import { RESURFACED } from "../snooze/queries";
import { SnoozeNotice } from "../snooze/snooze-notice";
import { useStatusLabel, useTasks } from "../tasks/queries";
import { AssignmentChip } from "./assignment";
import { Attachments } from "./attachments";
import { EarlierMails, LaterMails } from "./conversation";
import { DeliveryReportCard, DeliveryReportsReceived } from "./delivery-reports";
import { ExternalMark } from "./external-mark";
import { InvitationBar } from "./invitation-bar";
import { MailBody } from "./mail-body";
import { MessageDetails, SenderWarnings, useSenderWarnings } from "./message-details";
import { AddressedBadge } from "./message-row-parts";
import { Toolbar, useCloseMail } from "./message-toolbar";
import { useEmail, useMailAccounts } from "./queries";
import { ReceiptRequest, ReceiptsReceived } from "./receipts";
import { ScheduledNotice } from "./scheduled-notice";
import { SenderPanel } from "./sender-panel";
import { SpamAiNote } from "./spam-ai-note";
import { TransportNote } from "./transport-note";
import { UnsubscribeButton } from "./unsubscribe";

type Props = { accountId: string; mailbox: Mailbox; emailId: string | undefined };

type Detail = NonNullable<ReturnType<typeof useEmail>["data"]>;

/** Opening a mail marks it read, once per mail (if the mailbox allows it). */
const useMarkRead = (accountId: string, mailbox: Mailbox, email: Detail | null | undefined) => {
  const actions = useEmailActions(accountId);
  const markedFor = useRef<string | null>(null);
  const { canMarkSeen } = mailboxRights(mailbox);
  useEffect(() => {
    if (canMarkSeen && email && isUnread(email) && markedFor.current !== email.id) {
      markedFor.current = email.id;
      void actions.setSeen([email.id], true);
      // Read, a mail back from Wiedervorlage takes its place by date again.
      if (email.keywords[RESURFACED]) {
        void actions.setCategory([email.id], RESURFACED, false).catch(() => undefined);
      }
    }
  }, [canMarkSeen, email, actions]);
};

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

type View = { accountId: string; mailbox: Mailbox; email: Detail };
type DetailsToggle = { showDetails: boolean; toggleDetails: () => void };

/**
 * The own address the mail went to, as in the list: only another than the main one, also one that
 * only Delivered-To names (Bcc, a list).
 */
const OwnAddressBadge = ({ accountId, email }: { accountId: string; email: Detail }) => {
  const address = addressBadge(email, useOwnAddresses().of(accountId));
  return address ? <AddressedBadge address={address} /> : null;
};

/** The sender with picture, the recipients, "Details", and the notes about how it came. */
const SenderLine = ({
  accountId,
  mailbox,
  email,
  showDetails,
  toggleDetails,
}: View & DetailsToggle) => {
  const photoOf = usePhotoOf();
  return (
    <div className="flex items-center gap-3">
      <Avatar
        name={displayName(email.from?.[0])}
        photo={photoOf(mailSenderKey(email.from?.[0], email.authenticationResults))}
        size={38}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{displayName(email.from?.[0])}</span>
          <ExternalMark address={email.from?.[0]?.email} />
        </span>
        <span className="truncate text-[13px] text-muted">
          {email.from?.[0]?.email} → {formatAddressList(email.to)}
          {email.cc?.length ? `, Cc: ${formatAddressList(email.cc)}` : ""}
        </span>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3">
          {/* Its own place in the row that wraps: beside the recipients it squeezed the sender. */}
          <OwnAddressBadge accountId={accountId} email={email} />
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={toggleDetails}
            className="flex items-center gap-1 text-[12px] text-muted hover:text-fg"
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
      <span className="hidden shrink-0 text-[13px] text-muted sm:block">
        {readingDate(email.receivedAt)}
      </span>
    </div>
  );
};

/** The shared mailbox's note, the subject, assignment, tasks, categories and the sender. */
const MailHeader = (props: View & DetailsToggle) => {
  const { accountId, email } = props;
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const notice = account ? mailboxNotice(account) : undefined;
  const subject = useShownSubject({ id: email.id, subject: email.subject ?? null });
  const categories = categoriesOn(email.keywords, useCategories(accountId));
  return (
    <header className="flex flex-col gap-3">
      {notice && account ? (
        <p
          title={m.mail_shared_mailbox_hint({ address: account.name })}
          className="m-0 flex max-w-full items-center gap-1.5 self-start rounded-md bg-subtle px-2 py-1 text-[12px] text-muted"
        >
          <Users size={14} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{notice}</span>
        </p>
      ) : null}
      <h2 className="m-0 text-[22px] leading-snug font-semibold">
        {subject || m.mail_no_subject()}
      </h2>
      {account && !account.isPersonal ? <AssignmentChip email={email} /> : null}
      <MailTasks email={email} />
      <DiscussedNotice emailId={email.id} threadId={email.threadId ?? null} />
      {categories.length ? (
        <div className="-mt-1 flex flex-wrap gap-1">
          <CategoryChips categories={categories} />
        </div>
      ) : null}
      <EarlierMails accountId={accountId} email={email} />
      <SenderLine {...props} />
    </header>
  );
};

/** The attachments to list: not pictures in the text, invitations or a delivery report's status. */
const listedAttachments = (email: Detail) =>
  email.attachments.filter(
    (part) =>
      (!part.cid || part.disposition === "attachment") &&
      !isInlineInvitation(part) &&
      // A delivery report's status is shown as the report (DeliveryReportCard).
      !isStatusPart(part),
  );

/** The body: decrypted, an S/MIME wrapper, or the text with its signature notes and attachments. */
const MailContent = ({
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
  if (pgp === "encrypted") return <EncryptedMail accountId={accountId} email={email} />;
  if (smimeWrapped)
    return <SmimeMail accountId={accountId} email={email} encrypted={smime === "encrypted"} />;
  return (
    <>
      {pgp === "signed" ? <SignedNote accountId={accountId} email={email} /> : null}
      {smime === "signed" ? <SmimeSignedNote accountId={accountId} email={email} /> : null}
      <MailBody accountId={accountId} email={email} />
      <Attachments
        accountId={accountId}
        parts={attachments}
        subject={email.subject}
        // Stalwart writes Authentication-Results only for mail from the internet (sender-check.ts).
        fromOutside={Boolean(email.authenticationResults?.[0])}
      />
    </>
  );
};

/** Notes above the body: scheduled, Wiedervorlage, warnings, invitation, receipts and reports. */
const MailNotices = ({ accountId, mailbox, email }: View) => (
  <>
    <ScheduledNotice accountId={accountId} emailId={email.id} />
    {mailbox.role === "snoozed" ? (
      <SnoozeNotice
        accountId={accountId}
        emailId={email.id}
        canChange={mailboxRights(mailbox).canRemove}
      />
    ) : null}
    <SenderWarnings email={email} />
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

/** So lang darf die Adresse im Knopf sein, damit „Antworten an … …“ auf ein Handy (360 px) passt. */
const REPLY_ADDRESS_MAX = 28;

/**
 * „Antworten an …“ nennt, wohin die Antwort geht (lib/reply-target.ts); bei einer Absender-Warnung
 * die Adresse in Warnfarbe, ganz im Tooltip.
 */
const QuickReply = ({ accountId, email }: { accountId: string; email: Detail }) => {
  const target = replyTarget(email, useOwnAddresses().of(accountId), useSenderWarnings(email));
  const warned = target.kind === "address";
  return (
    <Button
      asChild
      variant="outline"
      className={cn(
        "h-10 min-w-0 basis-full justify-start rounded-[10px] font-normal sm:min-w-[200px] sm:flex-1 sm:basis-auto",
        warned ? "border-danger/40 text-danger" : "text-muted",
      )}
      title={warned ? m.mail_reply_to({ name: target.address }) : m.mail_reply()}
      shortcut="reply"
    >
      <Link to="." search={(prev) => ({ ...prev, compose: "reply" })}>
        <span className="truncate">
          {m.mail_reply_to({
            name: warned ? shortAddress(target.address, REPLY_ADDRESS_MAX) : target.name,
          })}
        </span>
      </Link>
    </Button>
  );
};

/** Antworten, Allen antworten, Weiterleiten below the mail. */
const ReplyButtons = ({ accountId, email }: { accountId: string; email: Detail }) => (
  <div className="flex flex-wrap gap-2">
    <QuickReply accountId={accountId} email={email} />
    <Button
      asChild
      variant="outline"
      className="h-10 flex-1 rounded-[10px] sm:flex-none"
      title={m.mail_reply_all()}
      shortcut="replyAll"
    >
      <Link to="." search={(prev) => ({ ...prev, compose: "replyAll" })}>
        {m.mail_reply_all()}
      </Link>
    </Button>
    <Button
      asChild
      variant="outline"
      className="h-10 flex-1 rounded-[10px] sm:flex-none"
      title={m.mail_forward()}
      shortcut="forward"
    >
      <Link to="." search={(prev) => ({ ...prev, compose: "forward" })}>
        {m.mail_forward()}
      </Link>
    </Button>
  </div>
);

export const MessageView = ({ accountId, mailbox, emailId }: Props) => {
  const { data: email, isPending } = useEmail(accountId, emailId);
  // Open for one mail; the next mail starts folded again.
  const [detailsFor, setDetailsFor] = useState<string | null>(null);
  const wide = useMediaQuery("(min-width: 1536px)");
  const close = useCloseMail();
  // Here, not in the toolbar: Esc also closes a mail that is still loading (j, k, Esc in a row).
  useShortcuts({ esc: emailId ? () => void close() : undefined });
  useMarkRead(accountId, mailbox, email);
  if (!emailId) {
    return (
      <div className="flex flex-1 items-center justify-center text-[14px] text-muted">
        {m.mail_pick()}
      </div>
    );
  }
  if (isPending) return <div className="p-6 text-[14px] text-muted">{m.common_loading()}</div>;
  if (!email) return <div className="p-6 text-[14px] text-muted">{m.mail_pick()}</div>;
  const showDetails = detailsFor === email.id;
  const toggleDetails = () => setDetailsFor(showDetails ? null : email.id);
  const attachments = listedAttachments(email);
  const view = { accountId, mailbox, email };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Toolbar accountId={accountId} mailbox={mailbox} email={email} />
      <div className="flex min-h-0 flex-1">
        {/*
          The column stays narrow enough to read (about 80 characters) and stands in the middle:
          on a wide pane, left-aligned, it left an empty half beside it.
        */}
        <article className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[780px] flex-col gap-[18px] px-5 pt-5 pb-8 md:px-6 xl:px-8">
            <MailHeader {...view} showDetails={showDetails} toggleDetails={toggleDetails} />
            <MailNotices {...view} />
            {showDetails ? <MessageDetails email={email} attachments={attachments} /> : null}
            <MailContent accountId={accountId} email={email} attachments={attachments} />
            <LaterMails accountId={accountId} email={email} />
            <ReplyButtons accountId={accountId} email={email} />
          </div>
        </article>
        {/* Only mounted when there is room (2xl), so smaller screens load nothing for it. */}
        {wide ? <SenderPanel accountId={accountId} email={email} /> : null}
      </div>
    </div>
  );
};
