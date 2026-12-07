/** The mark „Extern“ beside a sender from outside the company, while the hint is switched on. */
import { isExternal } from "@/lib/external-hint";
import { useInsideDomains } from "@/mail-core/external-hint";
import { ExternalPill } from "@/mail-core/external-pill";
import { m } from "@/paraglide/messages";

export const ExternalMark = ({ address }: { address: string | undefined }) => {
  const inside = useInsideDomains();
  if (!inside || !address || !isExternal(address, inside)) return null;
  return <ExternalPill title={m.mail_external_title()} />;
};
