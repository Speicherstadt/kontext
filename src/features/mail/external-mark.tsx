/**
 * Die Marke neben einem Absender, in Rot, wenn er nur vorgibt: „Ähnliche Domain“, wenn seine
 * Domain einer eigenen oder einer Partnerdomain nur ähnelt, „Name passt nicht“, wenn der Name eines
 * Kollegen von fremder Adresse kommt (beides immer). Sonst „Extern“ für einen von außen, solange
 * der Hinweis an ist.
 */
import { Globe, ShieldAlert } from "lucide-react";
import { useColleagueNames } from "@/directory/queries";
import { impersonatedColleague } from "@/lib/colleague-name";
import { domainOf, isExternal } from "@/lib/external-hint";
import { lookalikeOf } from "@/lib/lookalike";
import { useCompanyDomains, useInsideDomains, useShieldedDomains } from "@/mail-core/external-hint";
import type { EmailAddress } from "@/model/jmap";
import { m } from "@/paraglide/messages";

const MARK =
  "inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium";

/** Was die rote Marke sagt, wenn der Absender nur vorgibt. */
const useWarning = (from: EmailAddress | undefined): { label: string; title: string } | null => {
  const resembles = lookalikeOf(domainOf(from?.email ?? ""), useShieldedDomains());
  const colleague = impersonatedColleague(from, useColleagueNames(), useCompanyDomains());
  if (resembles) return { label: m.mail_lookalike(), title: m.mail_lookalike_title({ resembles }) };
  if (colleague)
    return {
      label: m.mail_colleague_name(),
      title: m.mail_colleague_name_title({ colleague: colleague.name }),
    };
  return null;
};

export const ExternalMark = ({ from }: { from: EmailAddress | undefined }) => {
  const inside = useInsideDomains();
  const warning = useWarning(from);
  if (warning)
    return (
      <span title={warning.title} className={`${MARK} bg-danger/10 text-danger`}>
        <ShieldAlert size={12} aria-hidden="true" />
        {warning.label}
      </span>
    );
  if (!inside || !from?.email || !isExternal(from.email, inside)) return null;
  return (
    <span title={m.mail_external_title()} className={`${MARK} bg-warn/10 text-warn`}>
      <Globe size={12} aria-hidden="true" />
      {m.mail_external()}
    </span>
  );
};
