/**
 * Wer bei einer Antwort „ich“ ist (`replyRecipients`), für Editor und Schnellantwort: die Adressen
 * des Postfachs, in dem die Mail liegt, beim eigenen auch die der weiteren Postfächer (Gmail, …).
 * Deren Mails landen dort, sie sind aber keine Identitäten in Stalwart (own-addresses.ts). Was im
 * eigenen „Gesendet“ liegt, hat man selbst geschickt: Dort zählt jede eigene Identität, auch info@.
 */
import { usePrincipals } from "@/directory/queries";
import { useExternalAccounts } from "@/external-accounts/queries";
import type { EmailSummary } from "@/jmap/types";
import { findRole } from "@/lib/mailboxes";
import { useIdentities, useMailAccountState, useMailboxes } from "./accounts";
import { useOwnAddresses } from "./own-addresses";

type Original = Pick<EmailSummary, "mailboxIds"> | null | undefined;

export const useReplyAddresses = () => {
  const own = useOwnAddresses();
  const { accounts, ready: listed } = useMailAccountState();
  // Ohne die Principals gilt ein gemeinsames Postfach noch nicht als eines (accounts.ts).
  const { isLoading: principalsLoading } = usePrincipals();
  const external = useExternalAccounts();
  const ownId = accounts.find((account) => account.isPersonal)?.id ?? "";
  const mailboxes = useMailboxes(ownId);
  const identities = useIdentities(ownId);
  const inSent = (original: Original) => {
    const sent = findRole(mailboxes.data ?? [], "sent");
    return Boolean(sent && original?.mailboxIds?.[sent.id]);
  };
  const beyondMailbox = (original: Original) => [
    ...(external.data ?? []).map((account) => account.email),
    ...(inSent(original) ? (identities.data ?? []).map((identity) => identity.email) : []),
  ];
  return {
    /** `original`: die beantwortete Mail, sobald sie geladen ist. */
    of: (accountId: string, original?: Original): string[] => [
      ...new Set([...own.of(accountId), ...(accountId === ownId ? beyondMailbox(original) : [])]),
    ],
    /** Ob `of` endgültig ist; der Editor füllt sich nur einmal. */
    ready: (accountId: string): boolean =>
      listed &&
      !principalsLoading &&
      !external.isPending &&
      !mailboxes.isPending &&
      own.ready(accountId),
  };
};
