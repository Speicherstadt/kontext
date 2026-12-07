/** The mark „Extern“ beside a sender from outside the company, while the hint is switched on. */

import { ExternalPill } from "@/mail-core/external-pill";
import { useIsExternal } from "@/mail-core/use-is-external";
import { m } from "@/paraglide/messages";

export const ExternalMark = ({ address }: { address: string | undefined }) => {
  const isExternal = useIsExternal();
  if (!address || !isExternal(address)) return null;
  return <ExternalPill title={m.mail_external_title()} />;
};
