/**
 * The own addresses of each mailbox and the name of the own one (lib/own-addresses.ts), from the
 * identities Stalwart keeps per address. Asked only for the own mailbox and the shared ones one
 * belongs to: a mailbox merely shared for reading answers "forbidden" and would refetch that on
 * every mount (use-send-route.ts).
 */
import { useQueries, useQuery } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useExternalAccounts } from "@/external-accounts/queries";
import type { Identity } from "@/jmap/types";
import { sameAddress } from "@/lib/addresses";
import type { MailAccount } from "@/lib/mail-accounts";
import { badgeAddresses, mailboxAddresses, mailboxLabel } from "@/lib/own-addresses";
import { identitiesQuery, useMailAccounts } from "./accounts";

export type OwnAddresses = {
  /** The mailbox's own addresses, the main one first; empty where they are not known. */
  of: (accountId: string) => string[];
  /** Whether `of` is final: the identities are there, or they never come (read-only, failed). */
  ready: (accountId: string) => boolean;
  /** The name the sidebar and the lists give the mailbox. */
  label: (account: MailAccount) => string;
};

const useIdentitiesByAccount = (accounts: MailAccount[]) => {
  const client = useClient();
  const own = accounts.find((account) => account.isPersonal);
  const ownQuery = useQuery({
    ...identitiesQuery(client, own?.id ?? ""),
    enabled: Boolean(own),
  });
  const ownIdentities = ownQuery.data;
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
  const ownReady = !own || !ownQuery.isPending;
  const pending = new Set(members.filter((_, i) => shared[i]?.isPending).map(({ id }) => id));
  return { byAccount, sharedReady: pending.size === 0, ownReady, pending };
};

export const useOwnAddresses = (): OwnAddresses => {
  const accounts = useMailAccounts();
  const {
    byAccount: identities,
    sharedReady,
    ownReady,
    pending,
  } = useIdentitiesByAccount(accounts);
  // Every address of the other mailboxes: Stalwart lists all addresses of a person's groups among
  // the person's identities, also those in a second domain (crates/common/src/cache/principals.rs,
  // `build_account_info`); only the shared mailboxes' own identities tell them apart.
  const othersOf = (account: MailAccount) =>
    accounts
      .filter((other) => other.id !== account.id)
      .flatMap((other) => [
        other.name,
        ...(account.isPersonal ? (identities.get(other.id) ?? []) : []).map((i) => i.email),
      ]);
  const of = (accountId: string) => {
    const account = accounts.find((candidate) => candidate.id === accountId);
    const list = identities.get(accountId);
    if (!account || !list || (account.isPersonal && !sharedReady)) return [];
    return mailboxAddresses(account.name, list, othersOf(account));
  };
  const label = (account: MailAccount) => {
    // The name of the main address's identity: Stalwart gives it the account's description.
    const person = identities
      .get(account.id)
      ?.find((identity) => sameAddress(identity.email, account.name))?.name;
    return mailboxLabel(account, of(account.id), person);
  };
  const ready = (accountId: string) => {
    const personal = accounts.find((account) => account.id === accountId)?.isPersonal;
    return ownReady && (personal ? sharedReady : !pending.has(accountId));
  };
  return { of, ready, label };
};

/**
 * Die Adressen für das Abzeichen eines Postfachs (`addressBadge`): `of`, beim eigenen Postfach dazu
 * die der weiteren Postfächer, die hineingeholt werden, gleich in welchem Zustand: Eines mit
 * fehlgeschlagener Anmeldung hat seine Mails trotzdem gebracht (#570).
 */
export const useBadgeAddresses = (): ((accountId: string) => string[]) => {
  const { of } = useOwnAddresses();
  const accounts = useMailAccounts();
  const external = (useExternalAccounts().data ?? []).map((account) => account.email);
  return (accountId) =>
    badgeAddresses(
      of(accountId),
      accounts.some((account) => account.id === accountId && account.isPersonal),
      external,
    );
};
