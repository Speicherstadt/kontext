/**
 * Die Logos der Firmen, mit denen man zu tun hat (server/logos/, lib/sender-logo.ts). Die App fragt
 * einmal nach allen Domains, die sie kennt, nie nach der einer einzelnen Mail und nie nach denen aus
 * dem privaten Adressbuch (queries.ts); was der Server erst holen muss, kommt über die
 * Live-Verbindung nach (features/live).
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useColleagueNames } from "@/directory/queries";
import { type ConfirmedSender, logoDomains, logoFinder } from "@/lib/sender-logo";
import {
  useCompanyDomains,
  useExternalHint,
  useShieldedDomains,
  useTrustedDomains,
} from "@/mail-core/external-hint";

const KEY = ["logos"];
const HOUR = 60 * 60_000;

type Versions = Record<string, number>;
const NONE: Versions = {};

/** Ohne Antwort bleiben die Initialen; ein Logo ist keine Fehlermeldung wert. */
const askLogos = async (domains: string[]): Promise<Versions> => {
  const response = await fetch("/api/logos", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ domains }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { logos: Versions }).logos;
};

/** `contactDomains`: die Domains der geteilten Kontakte; undefined, solange sie nicht geladen sind. */
export const useLogoOf = (
  contactDomains: string[] | undefined,
): ((sender: ConfirmedSender) => string | undefined) => {
  const { data: hint, isPending } = useExternalHint();
  const trusted = useTrustedDomains();
  const shielded = useShieldedDomains();
  const companyDomains = useCompanyDomains();
  const colleagues = useColleagueNames();
  const contacts = useMemo(() => new Set(logoDomains(contactDomains ?? [])), [contactDomains]);
  const named = useMemo(() => [...(hint?.partners ?? []), ...trusted], [hint, trusted]);
  const asked = useMemo(() => logoDomains([...named, ...contacts]), [named, contacts]);
  const { data: versions = NONE } = useQuery({
    queryKey: [...KEY, asked],
    queryFn: () => askLogos(asked),
    enabled: contactDomains !== undefined && !isPending && asked.length > 0,
    staleTime: HOUR,
    placeholderData: keepPreviousData,
    retry: false,
  });
  return useMemo(
    () => logoFinder({ versions, contacts, named, shielded, trusted, colleagues, companyDomains }),
    [versions, contacts, named, shielded, trusted, colleagues, companyDomains],
  );
};
