import { useState } from "react";
import { useLeaveMissing } from "@/components/restored-place";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/components/use-media-query";
import { ShortcutsPaused, useShortcuts } from "@/components/use-shortcuts";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { readingOffline } from "@/lib/reading-offline";
import { useConversationLayout } from "@/mail-core/conversation-settings";
import { useShownSubject } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { EarlierMails, LaterMails } from "./conversation";
import { ConversationView } from "./conversation-view";
import {
  type DetailsToggle,
  listedAttachments,
  MailContent,
  MailMeta,
  MailNotices,
  SenderLine,
  SharedMailboxNote,
  useMarkRead,
  type View,
} from "./mail-parts";
import { MailPlaceholder } from "./mail-placeholder";
import { MessageDetails } from "./message-details";
import { Toolbar, useCloseMail } from "./message-toolbar";
import { useEmail } from "./queries";
import { useReading } from "./readers";
import { ReplyButtons } from "./reply-buttons";
import { SenderPanel } from "./sender-panel";
import { useNextMail } from "./use-next-mail";

type Props = { accountId: string; mailbox: Mailbox; emailId: string | undefined };

/** The shared mailbox's note, the subject, assignment, tasks, categories and the sender. */
const MailHeader = (props: View & DetailsToggle) => {
  const { accountId, email } = props;
  const subject = useShownSubject({ id: email.id, subject: email.subject ?? null });
  return (
    <header className="flex flex-col gap-3">
      <SharedMailboxNote accountId={accountId} email={email} />
      <h2 className="m-0 text-[22px] leading-snug font-semibold">
        {subject || m.mail_no_subject()}
      </h2>
      <MailMeta accountId={accountId} email={email} />
      <EarlierMails accountId={accountId} email={email} />
      <SenderLine {...props} />
    </header>
  );
};

/** Eine Mail mit der Unterhaltung als Zeilen darüber und darunter, und die Antwort darunter. */
const SingleMail = ({ accountId, mailbox, email }: View) => {
  // Offen für eine Mail; die nächste beginnt wieder zugeklappt.
  const [detailsFor, setDetailsFor] = useState<string | null>(null);
  const showDetails = detailsFor === email.id;
  const toggleDetails = () => setDetailsFor(showDetails ? null : email.id);
  const attachments = listedAttachments(email);
  const view = { accountId, mailbox, email };
  return (
    <div className="mx-auto flex w-full max-w-[780px] flex-col gap-[18px] px-5 pt-5 pb-8 md:px-6 xl:px-8">
      <MailHeader {...view} showDetails={showDetails} toggleDetails={toggleDetails} />
      <MailNotices {...view} />
      {showDetails ? <MessageDetails email={email} attachments={attachments} /> : null}
      <MailContent accountId={accountId} email={email} attachments={attachments} />
      <LaterMails accountId={accountId} email={email} />
      <ReplyButtons accountId={accountId} email={email} />
    </div>
  );
};

const OPEN_MAIL = ["email", "account"];

/** Am Handy mit „Zurück“: Die Leiste der Mail fehlt hier, und die installierte App hat keine eigene. */
const NotOnDevice = ({ onBack }: { onBack: () => void }) => (
  <>
    <p className="m-0">{m.offline_mail_missing()}</p>
    <Button onClick={onBack} className="mt-3 md:hidden">
      {m.mail_back()}
    </Button>
  </>
);

/**
 * Eine offene Mail. Die Leiste bleibt beim Wechsel stehen, der Inhalt darunter kommt neu herein,
 * auch nach oben gescrollt; eine Änderung an derselben Mail (gelesen, markiert) und eine Antwort in
 * derselben Unterhaltung lassen ihn stehen. `quick`: beim schnellen Blättern ohne Bewegung.
 */
const OpenMail = ({ view, quick }: { view: View; quick: boolean }) => {
  const { accountId, mailbox, email } = view;
  const cards = useConversationLayout() === "cards";
  const wide = useMediaQuery("(min-width: 1536px)");
  return (
    <>
      <Toolbar accountId={accountId} mailbox={mailbox} email={email} />
      <div className="flex min-h-0 flex-1">
        {/*
          The column stays narrow enough to read (about 80 characters) and stands in the middle:
          on a wide pane, left-aligned, it left an empty half beside it. scroll-pb: Wer mit Tab
          einen Link erreicht, sieht ihn über der Statuszeile der Links (link-guard.tsx, über der
          Safe Area), nicht darunter (WCAG 2.2, SC 2.4.11).
        */}
        <article
          key={cards ? email.threadId : email.id}
          className={cn(
            "min-h-0 min-w-0 flex-1 scroll-pb-[calc(48px+env(safe-area-inset-bottom))] overflow-y-auto",
            quick || "enter-content",
          )}
        >
          {cards ? <ConversationView {...view} /> : <SingleMail {...view} />}
        </article>
        {/* Only mounted when there is room (2xl), so smaller screens load nothing for it. */}
        {wide ? <SenderPanel accountId={accountId} email={email} /> : null}
      </div>
    </>
  );
};

export const MessageView = ({ accountId, mailbox, emailId }: Props) => {
  const { data: email, isPending, isFetching } = useEmail(accountId, emailId);
  const next = useNextMail(emailId, email && { accountId, mailbox, email }, isPending);
  const close = useCloseMail();
  const reading = readingOffline.use();
  // Here, not in the toolbar: Esc also closes a mail that is still loading (j, k, Esc in a row).
  // Als Letztes: Sind Mails ausgewählt, gilt das erste Esc der Auswahl; danach steht der Fokus oft
  // noch auf dem Kästchen.
  useShortcuts({ esc: emailId ? () => void close() : undefined }, { last: true, onCheckbox: true });
  useMarkRead(accountId, mailbox, email, { loading: isFetching });
  useLeaveMissing(email === null && !reading, OPEN_MAIL);
  useReading(accountId, email, "open");
  if (!emailId) {
    return (
      <div className="flex flex-1 items-center justify-center text-[14px] text-muted">
        {m.mail_pick()}
      </div>
    );
  }
  if (!next.view && isPending) return <MailPlaceholder shown={next.late} />;
  if (!next.view) {
    return (
      <div className="p-6 text-[14px] text-muted">
        {reading ? <NotOnDevice onBack={() => void close()} /> : m.mail_pick()}
      </div>
    );
  }
  return (
    <ShortcutsPaused value={next.held}>
      <div inert={next.held} className="flex h-full min-h-0 flex-col">
        <OpenMail view={next.view} quick={next.quick} />
      </div>
    </ShortcutsPaused>
  );
};
