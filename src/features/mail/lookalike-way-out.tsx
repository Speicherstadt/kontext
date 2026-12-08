/**
 * Der Ausweg aus einem Fehlalarm „Ähnliche Domain“ (#448), unter der Warnung: Die Firmenverwaltung
 * trägt die Domain als vertrauenswürdig ein, alle anderen melden den Fehlalarm an die Adresse von
 * „Als Phishing melden“ (fehlt die, fehlt der Link). Für sich allein blendet niemand die Warnung
 * aus. Nur bei bestätigtem Absender: sonst hülfe der Eintrag nicht (lib/sender-check.ts).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIsCompanyAdmin } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import type { EmailDetail } from "@/jmap/types";
import { parseSenderCheck, trustableDomain } from "@/lib/sender-check";
import { EXTERNAL_HINT_KEY, trustDomain } from "@/mail-core/external-hint";
import { m } from "@/paraglide/messages";
import { useReportFalseAlarm } from "./report-phishing";

type Warning = { domain: string; resembles: string };

/** 44 px on the phone, where a finger hits it (WCAG 2.5.5). */
const PHONE_TARGET = "max-md:h-11";

const TrustDomain = ({ domain, resembles }: { domain: string; resembles: string }) => {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const queryClient = useQueryClient();
  const trust = useMutation({
    mutationFn: () => trustDomain(domain),
    onSuccess: () => {
      setOpen(false);
      toast.show(m.mail_trust_done({ domain }));
    },
    onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXTERNAL_HINT_KEY }),
  });
  return (
    <>
      <Button className={PHONE_TARGET} onClick={() => setOpen(true)}>
        {m.mail_trust_domain()}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={m.mail_trust_title()}>
        <p className="m-0 font-mono text-[18px] font-semibold break-all">{domain}</p>
        <p className="m-0 text-[13px] text-muted">{m.mail_trust_text({ resembles })}</p>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>{m.mail_trust_cancel()}</Button>
          <Button variant="primary" disabled={trust.isPending} onClick={() => trust.mutate()}>
            {m.mail_trust_confirm()}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

const ReportFalseAlarm = ({
  accountId,
  email,
  warning,
}: {
  accountId: string;
  email: EmailDetail;
  warning: Warning;
}) => {
  const toast = useToast();
  const report = useReportFalseAlarm(accountId, email);
  const send = useMutation({
    mutationFn: () => report?.(warning) ?? Promise.resolve(),
    onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
  });
  if (!report) return null;
  return (
    <Button
      className={PHONE_TARGET}
      disabled={send.isPending || send.isSuccess}
      onClick={() => send.mutate()}
    >
      {send.isSuccess ? m.mail_false_alarm_done() : m.mail_false_alarm()}
    </Button>
  );
};

export const LookalikeWayOut = ({
  accountId,
  email,
  warning,
}: {
  accountId: string;
  email: EmailDetail;
  warning: Warning;
}) => {
  const admin = useIsCompanyAdmin();
  const domain = trustableDomain(
    parseSenderCheck(email.authenticationResults),
    email.from?.[0],
    warning,
  );
  if (!domain) return null;
  return (
    <span className="flex flex-wrap gap-2">
      {admin ? (
        <TrustDomain domain={domain} resembles={warning.resembles} />
      ) : (
        <ReportFalseAlarm accountId={accountId} email={email} warning={warning} />
      )}
    </span>
  );
};
