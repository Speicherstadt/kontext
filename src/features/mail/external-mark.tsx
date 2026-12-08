/**
 * Die Marke neben einem Absender: „Ähnliche Domain“ in Rot, wenn seine Domain einer eigenen oder
 * einer Partnerdomain nur ähnelt (immer), sonst „Extern“ für einen von außen, solange der Hinweis an ist.
 */
import { Globe, ShieldAlert } from "lucide-react";
import { domainOf, isExternal } from "@/lib/external-hint";
import { lookalikeOf } from "@/lib/lookalike";
import { useInsideDomains, useShieldedDomains } from "@/mail-core/external-hint";
import { m } from "@/paraglide/messages";

const MARK =
  "inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium";

export const ExternalMark = ({ address }: { address: string | undefined }) => {
  const inside = useInsideDomains();
  const resembles = lookalikeOf(domainOf(address ?? ""), useShieldedDomains());
  if (resembles)
    return (
      <span
        title={m.mail_lookalike_title({ resembles })}
        className={`${MARK} bg-danger/10 text-danger`}
      >
        <ShieldAlert size={12} aria-hidden="true" />
        {m.mail_lookalike()}
      </span>
    );
  if (!inside || !address || !isExternal(address, inside)) return null;
  return (
    <span title={m.mail_external_title()} className={`${MARK} bg-warn/10 text-warn`}>
      <Globe size={12} aria-hidden="true" />
      {m.mail_external()}
    </span>
  );
};
