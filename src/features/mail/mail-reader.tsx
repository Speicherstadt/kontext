/**
 * Die offene Mail einer Liste über mehrere Ordner (Suche, Sammelordner), mit der Leiste des Ordners,
 * in dem sie liegt; ohne geladene Mail der Posteingang.
 */
import type { Mailbox } from "@/jmap/types";
import { findRole } from "@/lib/mailboxes";
import { MessageView } from "./message-view";
import { useEmail } from "./queries";

type Props = { accountId: string; emailId: string | undefined; mailboxes: Mailbox[] };

export const MailReader = ({ accountId, emailId, mailboxes }: Props) => {
  const { data: email } = useEmail(accountId, emailId);
  const mailbox =
    mailboxes.find((candidate) => email?.mailboxIds[candidate.id]) ?? findRole(mailboxes, "inbox");
  return mailbox ? <MessageView accountId={accountId} mailbox={mailbox} emailId={emailId} /> : null;
};
