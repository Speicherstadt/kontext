/**
 * Die Marken neben einem Absender, in der Liste und beim Lesen dieselben (Mark, components/ui):
 * - in Rot, wenn er nur vorgibt: „Ähnliche Domain“, wenn seine Domain einer eigenen oder einer
 *   Partnerdomain nur ähnelt (nicht bei einer vertrauenswürdigen Domain mit bestätigtem Absender,
 *   #448), „Name passt nicht“, wenn der Name eines Kollegen von fremder Adresse kommt (immer);
 * - sonst „Extern“ für einen von außen, solange der Hinweis an ist;
 * - neutral „Erster Kontakt“ für einen, mit dem das Postfach noch keine Mail hatte
 *   (mail-core/sender-history.ts): meist ein neuer Kunde, keine Warnung;
 * - neutral „Frühere Mails im Spam“, wenn dort schon eine ältere von ihm liegt. Auch das wertet
 *   nicht: Im Spam kann die erste Anfrage eines Kunden gelandet sein.
 */
import { Link } from "@tanstack/react-router";
import { Globe, Handshake, History, type LucideIcon, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { ExplainedMark, Mark, MarkSymbol, type MarkTone } from "@/components/ui/mark";
import { useColleagueNames } from "@/directory/queries";
import { impersonatedColleague } from "@/lib/colleague-name";
import { domainOf, isExternal } from "@/lib/external-hint";
import { lookalikeOf } from "@/lib/lookalike";
import { parseSenderCheck, trustedFor } from "@/lib/sender-check";
import { type SenderMarkKind, symbolsInList } from "@/lib/sender-marks";
import {
  useCompanyDomains,
  useInsideDomains,
  useShieldedDomains,
  useTrustedDomains,
} from "@/mail-core/external-hint";
import type { SenderHistory } from "@/mail-core/sender-history";
import type { EmailAddress } from "@/model/jmap";
import { m } from "@/paraglide/messages";

type Props = {
  from: EmailAddress | undefined;
  /** What the mail server found (lib/sender-check.ts): a trusted domain counts only if confirmed. */
  authenticationResults: string[] | null | undefined;
  history: SenderHistory;
};

type SenderMark = {
  kind: SenderMarkKind;
  icon: LucideIcon;
  tone: MarkTone;
  label: string;
  hint: string;
  /** Beim Lesen unter der Erklärung. */
  more?: ReactNode;
};

/** Zur Suche nach den Mails des Absenders im Spam. */
const SpamLink = ({ address }: { address: string }) => (
  <Link
    to="/mail/$accountId/$mailboxId"
    params={{ accountId: "all", mailboxId: "search" }}
    search={{ q: m.mail_earlier_spam_search({ address }) }}
    className="tap-area text-accent-ink hover:underline"
  >
    {m.mail_earlier_spam_show()}
  </Link>
);

/** Was die rote Marke sagt, wenn der Absender nur vorgibt. */
const useWarning = ({ from, authenticationResults }: Omit<Props, "history">): SenderMark | null => {
  const domain = domainOf(from?.email ?? "");
  const trusted = trustedFor(parseSenderCheck(authenticationResults), domain, useTrustedDomains());
  const resembles = lookalikeOf(domain, useShieldedDomains(), trusted);
  const colleague = impersonatedColleague(from, useColleagueNames(), useCompanyDomains());
  const red = { kind: "warning", icon: ShieldAlert, tone: "danger" } as const;
  if (resembles)
    return { ...red, label: m.mail_lookalike(), hint: m.mail_lookalike_title({ resembles }) };
  if (colleague)
    return {
      ...red,
      label: m.mail_colleague_name(),
      hint: m.mail_colleague_name_title({ colleague: colleague.name }),
    };
  return null;
};

const useSenderMarks = ({ history, ...sender }: Props): SenderMark[] => {
  const inside = useInsideDomains();
  const warning = useWarning(sender);
  const address = sender.from?.email;
  const external = !warning && inside && address && isExternal(address, inside);
  return [
    ...(warning ? [warning] : []),
    ...(external
      ? [
          {
            kind: "external",
            icon: Globe,
            tone: "warn",
            label: m.mail_external(),
            hint: m.mail_external_title(),
          } as const,
        ]
      : []),
    ...(history.earlierSpam && address
      ? [
          {
            kind: "earlierSpam",
            icon: History,
            tone: "neutral",
            label: m.mail_earlier_spam(),
            hint: m.mail_earlier_spam_title(),
            more: <SpamLink address={address} />,
          } as const,
        ]
      : []),
    ...(history.firstContact
      ? [
          {
            kind: "firstContact",
            icon: Handshake,
            tone: "neutral",
            label: m.mail_first_contact(),
            hint: history.earlierSpam
              ? m.mail_first_contact_title_spam()
              : m.mail_first_contact_title(),
          } as const,
        ]
      : []),
  ];
};

/** In einer Zeile der Liste, die ein Link ist: Label, keine Knöpfe. Das Symbol ohne Farbe. */
export const ListSenderMarks = (props: Props) => {
  const marks = useSenderMarks(props);
  const symbols = symbolsInList(marks.map(({ kind }) => kind));
  return marks.map(({ kind, label, more: _more, ...mark }) =>
    symbols.has(kind) ? (
      <MarkSymbol key={kind} icon={mark.icon} hint={`${label} · ${mark.hint}`} />
    ) : (
      <Mark key={kind} {...mark}>
        {label}
      </Mark>
    ),
  );
};

/** Beim Lesen ausgeschrieben, die Erklärung auch beim Antippen. */
export const SenderMarks = (props: Props) =>
  useSenderMarks(props).map(({ kind, label, ...mark }) => (
    <ExplainedMark key={kind} {...mark}>
      {label}
    </ExplainedMark>
  ));
