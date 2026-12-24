/**
 * Wer bei einer Antwort „ich“ ist (`replyRecipients`), für Editor und Schnellantwort: die Adressen
 * des Postfachs, in dem die Mail liegt, beim eigenen auch die der weiteren Postfächer (Gmail, …).
 * Deren Mails landen dort, sie sind aber keine Identitäten in Stalwart (own-addresses.ts).
 */
import { usePrincipals } from "@/directory/queries";
import { useExternalAccounts } from "@/external-accounts/queries";
import { useMailAccountState } from "./accounts";
import { useOwnAddresses } from "./own-addresses";

export const useReplyAddresses = () => {
  const own = useOwnAddresses();
  const { accounts, ready: listed } = useMailAccountState();
  // Ohne die Principals gilt ein gemeinsames Postfach noch nicht als eines (accounts.ts).
  const { isLoading: principalsLoading } = usePrincipals();
  const external = useExternalAccounts();
  const isPersonal = (accountId: string) =>
    accounts.some((account) => account.id === accountId && account.isPersonal);
  return {
    of: (accountId: string): string[] => [
      ...own.of(accountId),
      ...(isPersonal(accountId) ? (external.data ?? []).map((account) => account.email) : []),
    ],
    /** Ob `of` endgültig ist; der Editor füllt sich nur einmal. */
    ready: (accountId: string): boolean =>
      listed && !principalsLoading && !external.isPending && own.ready(accountId),
  };
};
