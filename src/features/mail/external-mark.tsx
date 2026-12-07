/** The mark „Extern“ beside a sender from outside the company, while the hint is switched on. */
import { Globe } from "lucide-react";
import { useIsExternal } from "@/mail-core/use-is-external";
import { m } from "@/paraglide/messages";

export const ExternalMark = ({ address }: { address: string | undefined }) => {
  const isExternal = useIsExternal();
  if (!address || !isExternal(address)) return null;
  return (
    <span
      title={m.mail_external_title()}
      className="inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full bg-warn/10 px-1.5 text-[11px] font-medium text-warn-ink"
    >
      <Globe size={12} aria-hidden="true" />
      {m.mail_external()}
    </span>
  );
};
