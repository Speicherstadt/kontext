/**
 * The own addresses of each mailbox and the name of the own one (lib/own-addresses.ts), from the
 * identities Stalwart keeps per address. Asked only for the own mailbox and the shared ones one
 * belongs to: a mailbox merely shared for reading answers "forbidden" and would refetch that on
 * every mount (use-send-route.ts).
 */
import { useQueries, useQuery } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import type { Identity } from "@/jmap/types";
import { sameAddress } from "@/lib/addresses";
import type { MailAccount } from "@/lib/mail-accounts";
import { mailboxAddresses, mailboxLabel } from "@/lib/own-addresses";
import { identitiesQuery, useMailAccounts } from "./accounts";

export type OwnAddresses = {
  /** The mailbox's own addresses, the main one first; empty where they are not known. */
  of: (accountId: string) => string[];
  /** The name the sidebar and the lists give the mailbox. */
  label: (account: MailAccount) => string;
};

const useIdentitiesByAccount = (accounts: MailAccount[]) => {
  const client = useClient();
  const own = accounts.find((account) => account.isPersonal);
  const ownIdentities = useQuery({
    ...identitiesQuery(client, own?.id ?? ""),
    enabled: Boolean(own),
  }).data;
  const members = accounts.filter(
    (account) =>
      account.kind === "shared" &&
      (ownIdentities ?? []).some((identity) => sameAddress(identity.email, account.name)),
  );
  const shared = useQueries({
    queries: members.map((account) => identitiesQuery(client, account.id)),
  });
  const byAccount = new Map<string, Identity[]>();
  if (own && ownIdentities) byAccount.set(own.id, ownIdentities);
  members.forEach((account, index) => {
    const data = shared[index]?.data;
    if (data) byAccount.set(account.id, data);
  });
  return byAccount;
};

export const useOwnAddresses = (): OwnAddresses => {
  const accounts = useMailAccounts();
  const identities = useIdentitiesByAccount(accounts);
  const names = accounts.map((account) => account.name);
  const of = (accountId: string) => {
    const account = accounts.find((candidate) => candidate.id === accountId);
    const list = identities.get(accountId);
    if (!account || !list) return [];
    return mailboxAddresses(
      account.name,
      list,
      names.filter((name) => !sameAddress(name, account.name)),
    );
  };
  const label = (account: MailAccount) => {
    // The name of the main address's identity: Stalwart gives it the account's description.
    const person = identities
      .get(account.id)
      ?.find((identity) => sameAddress(identity.email, account.name))?.name;
    return mailboxLabel(account, of(account.id), person);
  };
  return { of, label };
};
