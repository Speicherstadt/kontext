/**
 * Hinweis „Extern“ in the app: what the server keeps (server/company/external-hint.ts), read once
 * per few minutes by every signed-in user, and changed by the Firmenverwaltung.
 */
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useSession } from "@/auth/session";
import { domainOf } from "@/lib/sender-check";

export type ExternalHint = {
  enabled: boolean;
  /** The partner domains; they count as inside. */
  partners: string[];
  /** Outside, but no lookalike once their sender is confirmed (#448, lib/sender-check.ts `trustedFor`). */
  trusted: string[];
  /** The company's own mail domains. */
  domains: string[];
};

export const EXTERNAL_HINT_KEY = ["company", "external-hint"];

/** Null where the server has no Firmenverwaltung (no Stalwart key): then there is no hint. */
export const getExternalHint = async (): Promise<ExternalHint | null> => {
  const response = await fetch("/api/company/external-hint", { credentials: "same-origin" });
  return response.ok ? ((await response.json()) as ExternalHint) : null;
};

export const saveExternalHint = async (change: {
  enabled: boolean;
  partners: string[];
}): Promise<void> => {
  const response = await fetch("/api/company/external-hint", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(change),
  });
  if (response.ok) return;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(error ?? String(response.status));
};

/** Sends one change of the trusted domains; the answer is the list as kept. */
const changeTrusted = async (method: "PUT" | "POST", body: unknown): Promise<string[]> => {
  const response = await fetch("/api/company/external-hint/trusted", {
    method,
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    trusted?: string[];
    error?: string;
  };
  if (response.ok && answer.trusted) return answer.trusted;
  throw new Error(answer.error ?? String(response.status));
};

/** The Firmenverwaltung's list, as a whole. */
export const saveTrustedDomains = (domains: string[]) => changeTrusted("PUT", { domains });

/** One domain more, from the warning in the reading pane. */
export const trustDomain = (domain: string) => changeTrusted("POST", { domain });

export const useExternalHint = () =>
  useQuery({
    queryKey: EXTERNAL_HINT_KEY,
    queryFn: getExternalHint,
    staleTime: 5 * 60_000,
    retry: false,
  });

/**
 * The domains that count as inside while the hint is switched on (own and partners); null while
 * it is off or not known yet, so nothing is marked or asked.
 */
export const useInsideDomains = (): string[] | null => {
  const { data } = useExternalHint();
  return data?.enabled ? [...data.domains, ...data.partners] : null;
};

const NONE: string[] = [];

/** Die vertrauenswürdigen Domains; leer, solange sie nicht bekannt sind. */
export const useTrustedDomains = (): string[] => useExternalHint().data?.trusted ?? NONE;

/**
 * Die Domains, gegen die ähnliche geprüft werden (src/lib/lookalike.ts): die der Konten in der
 * JMAP-Sitzung (alle auf dem eigenen Server) und die eigenen und Partnerdomains der Firma, ob der
 * Hinweis eingeschaltet ist oder nicht. Jede einmal.
 */
export const shieldedDomains = (
  hint: Pick<ExternalHint, "domains" | "partners"> | null | undefined,
  own: string[],
): string[] => [...new Set([...own, ...(hint?.domains ?? []), ...(hint?.partners ?? [])])];

/** Die Domains der Konten in der JMAP-Sitzung (alle auf dem eigenen Server); gecacht, billig. */
const useSessionDomains = (): string[] => {
  const { data: session } = useSession();
  return useMemo(
    () => Object.values(session?.accounts ?? {}).flatMap((account) => domainOf(account.name) ?? []),
    [session],
  );
};

/** Billig genug für jede Zeile der Liste: zwei gecachte Abfragen, einmal je Änderung gerechnet. */
export const useShieldedDomains = (): string[] => {
  const { data } = useExternalHint();
  const own = useSessionDomains();
  return useMemo(() => shieldedDomains(data, own), [data, own]);
};

/**
 * Die eigenen Domains der Firma, ohne Partner: die der Konten in der Sitzung und Stalwarts Domains
 * (`x:Domain`), ob der Hinweis an ist oder nicht. Eine Adresse darunter gehört einem Kollegen oder
 * ist ein Alias (lib/colleague-name.ts).
 */
export const useCompanyDomains = (): string[] => {
  const { data } = useExternalHint();
  const own = useSessionDomains();
  return useMemo(() => shieldedDomains(data && { ...data, partners: [] }, own), [data, own]);
};
