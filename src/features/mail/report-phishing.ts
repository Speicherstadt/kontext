/**
 * „Als Phishing melden“ in the reading pane: the mail goes as an attachment to the address the
 * Firmenverwaltung set (src/jmap/phishing-report.ts), then into Spam like „Als Spam markieren“.
 * „Fehlalarm melden“ (#448) goes the same way to the same address, and the mail stays where it is.
 * Undefined while no address is set: then neither is offered.
 */
import { useClient } from "@/auth/auth";
import { useSession } from "@/auth/session";
import { useToast } from "@/components/ui/toast";
import { sendPhishingReport } from "@/jmap/phishing-report";
import type { EmailDetail } from "@/jmap/types";
import { findRole } from "@/lib/mailboxes";
import { useEmailActions } from "@/mail-core/actions";
import { useSendAccount } from "@/mail-core/use-send-account";
import { m } from "@/paraglide/messages";
import { usePhishingReport } from "../company/phishing-report";

type Report = { subject: string; text: string };

/** Sends a mail to the report address with `email` attached; undefined while there is none. */
const useSendReport = (
  accountId: string,
  email: EmailDetail,
): { address: string; send: (report: Report) => Promise<void> } | undefined => {
  const client = useClient();
  const address = usePhishingReport();
  const { sendAccountId, identities, mailboxes } = useSendAccount(accountId);
  const { data: session } = useSession();
  if (!address) return undefined;
  const send = async ({ subject, text }: Report) => {
    const login = session?.username.toLowerCase();
    const identity =
      identities.find((candidate) => candidate.email.toLowerCase() === login) ?? identities[0];
    const drafts = findRole(mailboxes, "drafts");
    if (!identity || !drafts) throw new Error(m.mail_phishing_failed());
    await sendPhishingReport(client, {
      accountId: sendAccountId,
      identity,
      to: address,
      original: { blobId: email.blobId, subject: email.subject, size: email.size },
      draftsId: drafts.id,
      subject,
      text,
    });
  };
  return { address, send };
};

export const useReportPhishing = (
  accountId: string,
  email: EmailDetail,
  mailboxId: string,
): (() => Promise<void>) | undefined => {
  const toast = useToast();
  const actions = useEmailActions(accountId);
  const report = useSendReport(accountId, email);
  if (!report) return undefined;

  return async () => {
    await report.send({
      subject: m.mail_phishing_subject({ subject: email.subject ?? "" }),
      text: m.mail_phishing_text(),
    });
    await actions.markSpam([email.id], mailboxId, true);
    toast.show(m.mail_phishing_reported({ address: report.address }));
  };
};

/** „Fehlalarm melden“ for the warning about a lookalike domain: the IT decides whether to trust it. */
export const useReportFalseAlarm = (
  accountId: string,
  email: EmailDetail,
): ((warning: { domain: string; resembles: string }) => Promise<void>) | undefined => {
  const toast = useToast();
  const report = useSendReport(accountId, email);
  if (!report) return undefined;

  return async ({ domain, resembles }) => {
    await report.send({
      subject: m.mail_false_alarm_subject({ domain }),
      text: m.mail_false_alarm_text({ domain, resembles }),
    });
    toast.show(m.mail_false_alarm_reported({ address: report.address }));
  };
};
