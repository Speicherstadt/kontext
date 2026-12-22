/** Die Rückfrage vor einem auffälligen Link, mit dem Grund und der echten Domain (link-guard.tsx). */
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import type { LinkWarning } from "@/lib/link-check";
import { m } from "@/paraglide/messages";
import { openLink, type Pending } from "./link-guard";

const reason = (warning: LinkWarning): string => {
  switch (warning.kind) {
    case "mismatch":
      return m.mail_link_mismatch({ shown: warning.shown });
    case "credentials":
      return m.mail_link_credentials();
    case "ip":
      return m.mail_link_ip();
    case "script":
      return m.mail_link_script();
    case "unchecked":
      return m.mail_link_unchecked();
  }
};

/** "Link öffnen?" before a suspicious link: the reason, the real domain large; cancel is the default. */
export const LinkDialog = ({
  pending,
  onClose,
}: {
  pending: Pending | null;
  onClose: () => void;
}) => {
  const target = pending?.target;
  return (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={m.mail_link_open()}
      description={target?.warning ? reason(target.warning) : undefined}
    >
      {target ? (
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{m.mail_link_leads_to()}</span>
          <span className="text-[22px] font-semibold break-all text-danger">{target.host}</span>
          <span className="font-mono text-[12px] break-all text-muted">
            {target.before}
            {target.host}
            {target.after}
          </span>
        </div>
      ) : null}
      <DialogActions>
        <Button
          variant="ghost"
          onClick={() => {
            if (pending) openLink(pending.href);
            onClose();
          }}
        >
          {m.mail_link_open_anyway()}
        </Button>
        <Button variant="primary" autoFocus onClick={onClose}>
          {m.mail_link_cancel()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
