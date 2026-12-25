/**
 * Die Marke neben einem Absender, in Rot, wenn er nur vorgibt: „Ähnliche Domain“, wenn seine
 * Domain einer eigenen oder einer Partnerdomain nur ähnelt (nicht bei einer vertrauenswürdigen
 * Domain mit bestätigtem Absender, #448), „Name passt nicht“, wenn der Name eines Kollegen von
 * fremder Adresse kommt (immer). Sonst „Extern“ für einen von außen, solange der Hinweis an ist: in
 * der Liste, wo es fast jede Mail trägt, nur als Symbol, ausgeschrieben beim Lesen.
 */
import { Globe, ShieldAlert } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { useColleagueNames } from "@/directory/queries";
import { impersonatedColleague } from "@/lib/colleague-name";
import { domainOf, isExternal } from "@/lib/external-hint";
import { lookalikeOf } from "@/lib/lookalike";
import { parseSenderCheck, trustedFor } from "@/lib/sender-check";
import {
  useCompanyDomains,
  useInsideDomains,
  useShieldedDomains,
  useTrustedDomains,
} from "@/mail-core/external-hint";
import type { EmailAddress } from "@/model/jmap";
import { m } from "@/paraglide/messages";

const MARK =
  "inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium";

/** Was die rote Marke sagt, wenn der Absender nur vorgibt. */
const useWarning = (
  from: EmailAddress | undefined,
  authenticationResults: string[] | null | undefined,
): { label: string; title: string } | null => {
  const domain = domainOf(from?.email ?? "");
  const trusted = trustedFor(parseSenderCheck(authenticationResults), domain, useTrustedDomains());
  const resembles = lookalikeOf(domain, useShieldedDomains(), trusted);
  const colleague = impersonatedColleague(from, useColleagueNames(), useCompanyDomains());
  if (resembles) return { label: m.mail_lookalike(), title: m.mail_lookalike_title({ resembles }) };
  if (colleague)
    return {
      label: m.mail_colleague_name(),
      title: m.mail_colleague_name_title({ colleague: colleague.name }),
    };
  return null;
};

/** In der Zeile der Liste, die ein Link ist: kein Knopf, die Erklärung steht für Screenreader da. */
const ExternalSymbol = () => {
  const hint = `${m.mail_external()} · ${m.mail_external_title()}`;
  return (
    <Tooltip label={hint}>
      <span className="inline-flex h-[18px] shrink-0 items-center">
        <Globe size={12} aria-hidden="true" />
        <span className="sr-only">{hint}</span>
      </span>
    </Tooltip>
  );
};

export const ExternalMark = ({
  from,
  authenticationResults,
  symbolOnly = false,
}: {
  from: EmailAddress | undefined;
  /** What the mail server found (lib/sender-check.ts): a trusted domain counts only if confirmed. */
  authenticationResults: string[] | null | undefined;
  /** „Extern“ nur als Symbol; die roten Warnungen behalten ihren Text. */
  symbolOnly?: boolean;
}) => {
  const inside = useInsideDomains();
  const warning = useWarning(from, authenticationResults);
  if (warning)
    return (
      <span title={warning.title} className={`${MARK} bg-danger/10 text-danger`}>
        <ShieldAlert size={12} aria-hidden="true" />
        {warning.label}
      </span>
    );
  if (!inside || !from?.email || !isExternal(from.email, inside)) return null;
  if (symbolOnly) return <ExternalSymbol />;
  return (
    <span title={m.mail_external_title()} className={`${MARK} bg-warn/10 text-warn`}>
      <Globe size={12} aria-hidden="true" />
      {m.mail_external()}
    </span>
  );
};
