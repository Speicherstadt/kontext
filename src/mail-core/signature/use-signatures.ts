/** Die weiteren Signaturen und die Vorlagen der Firma laden, ändern und den Absendern zuordnen. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useClient } from "@/auth/auth";
import { useSession } from "@/auth/session";
import { externalIdOf } from "@/external-accounts/api";
import { CAPABILITIES } from "@/jmap/client";
import { type BookErrorType, changeSignatureBook, loadSignatureBook } from "@/jmap/signature-book";
import type { Identity } from "@/jmap/types";
import { EMPTY_BOOK, type SignatureBook } from "@/lib/signature-book";
import {
  type CompanySignatures,
  NO_COMPANY,
  type Signatures,
  signaturesOf,
} from "@/mail-core/signature/choice";
import { m } from "@/paraglide/messages";

/** Beginnt mit dem Konto: Ein Push (FileNode) holt sie nach der Änderung eines anderen Geräts neu. */
const bookKey = (accountId: string | undefined) => [accountId, "signature-book"];
/** Unter den Angaben der Person: Ändern sich die, stimmt auch die gefüllte Vorlage nicht mehr. */
const COMPANY_KEY = ["signature-details", "templates"];

const useAccountId = () => useSession().data?.primaryAccounts?.[CAPABILITIES.mail];

export const useSignatureBook = () => {
  const client = useClient();
  const accountId = useAccountId();
  return useQuery({
    queryKey: bookKey(accountId),
    queryFn: () => loadSignatureBook(client.request, accountId!),
    enabled: Boolean(accountId),
    staleTime: 60_000,
    retry: 1,
  });
};

/** Ohne Firmenverwaltung gibt es die Route nicht; ihr Pfad führt dann auf die Seite der App. */
const loadCompany = async (): Promise<CompanySignatures> => {
  const response = await fetch("/api/signature-details/templates", { credentials: "same-origin" });
  const json = response.headers.get("content-type")?.includes("application/json");
  if (!response.ok || !json) return NO_COMPANY;
  const company = (await response.json()) as CompanySignatures;
  // Die einzige Vorlage hat meist keinen Namen.
  const templates = company.templates.map((template) => ({
    ...template,
    name: template.name || m.company_signature(),
  }));
  return { ...company, templates };
};

export const useCompanySignatures = () =>
  useQuery({ queryKey: COMPANY_KEY, queryFn: loadCompany, staleTime: 60_000, retry: 1 });

/** Nach einem Fehler oder ohne Netz geht es mit der Signatur aus der Identität weiter. */
export const isSettled = ({
  isPending,
  fetchStatus,
}: {
  isPending: boolean;
  fetchStatus: string;
}) => !isPending || fetchStatus === "paused";

/** Ein weiteres Postfach (Gmail) schreibt mit der Signatur und den Standards der Adresse `login`. */
export const useSignatures = (identities: Identity[], login: string): Signatures => {
  const book = useSignatureBook();
  const company = useCompanySignatures();
  const ready = isSettled(book) && isSettled(company);
  return useMemo(
    () =>
      signaturesOf(
        identities,
        (identity) => (externalIdOf(identity) ? login : identity.email),
        book.data ?? EMPTY_BOOK,
        company.data ?? NO_COMPANY,
        ready,
      ),
    [identities, login, book.data, company.data, ready],
  );
};

const MESSAGES: Record<BookErrorType, () => string> = {
  mailboxFull: m.signatures_mailbox_full,
  uploadLimit: m.signatures_upload_limit,
  tooLarge: m.signatures_too_large,
  unreadable: m.signatures_unreadable,
  busy: m.signatures_busy,
};

/** Der Grund in Worten, wenn sich die Signaturen nicht speichern ließen. */
export const signatureError = (error: unknown): string => {
  const { type, message } = error as { type?: string; message: string };
  const known = type && Object.hasOwn(MESSAGES, type) ? MESSAGES[type as BookErrorType] : null;
  return known ? known() : m.common_error({ message });
};

export const useChangeSignatureBook = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  const accountId = useAccountId();
  return useMutation({
    mutationFn: (change: (book: SignatureBook) => SignatureBook) =>
      changeSignatureBook(client.request, accountId!, change),
    onSuccess: (book) => queryClient.setQueryData(bookKey(accountId), book),
  });
};
