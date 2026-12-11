/**
 * Hinweis „Erster Kontakt“ in the app (lib/first-contact.ts): which mails of a list, or the open
 * one, are the first from a sender. The rows of a page ask together, one JMAP request
 * (`batched`), and each answer is kept per account, sender and date, so the reading pane reuses
 * the list's.
 */
import { useQueries } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useContacts } from "@/contacts-core/queries";
import { usePrincipals } from "@/directory/queries";
import type { JmapClient } from "@/jmap/client";
import { haveEarlierMails } from "@/jmap/first-contact";
import { batched } from "@/lib/batched";
import {
  type FirstContactAsk,
  type FirstContactMail,
  firstContactAsks,
  listedMail,
} from "@/lib/first-contact";
import { findRole } from "@/lib/mailboxes";
import { pickKey } from "@/lib/selection";
import { useAllMailboxes, useMailAccounts } from "./accounts";
import { useOwnAddresses } from "./own-addresses";

const askers = new WeakMap<JmapClient, (ask: FirstContactAsk) => Promise<boolean>>();

/** One asker per client: what the rows ask in the same moment goes out as one request. */
const askerOf = (client: JmapClient) => {
  const known = askers.get(client);
  if (known) return known;
  const asker = batched((asks: FirstContactAsk[]) => haveEarlierMails(client, asks));
  askers.set(client, asker);
  return asker;
};

/**
 * Whom one knows: colleagues and shared mailboxes, the own addresses, everyone in an address book.
 * Undefined while that is loading, so no row is marked before its sender could be found.
 */
const useKnown = (): ((address: string) => boolean) | undefined => {
  const principals = usePrincipals();
  const contacts = useContacts();
  const own = useOwnAddresses();
  const accounts = useMailAccounts();
  if (principals.isLoading || contacts.isPending) return undefined;
  // One set, not findContact per row: the list asks for every row it has loaded.
  const addresses = new Set(
    [
      ...(principals.data ?? []).map((principal) => principal.email ?? ""),
      ...accounts.flatMap((account) => own.of(account.id)),
      ...contacts.data.flatMap((card) => Object.values(card.emails ?? {}).map((e) => e.address)),
    ]
      .filter(Boolean)
      .map((address) => address.trim().toLowerCase()),
  );
  return (address) => addresses.has(address);
};

/** The mails that are a first contact, by `pickKey` (account and mail). */
export const useFirstContacts = (mails: FirstContactMail[]): Set<string> => {
  const client = useClient();
  const known = useKnown();
  const mailboxes = useAllMailboxes();
  // Only once the account's folders are known: without its spam folder a mail there would count.
  const asks = (known ? firstContactAsks(mails, known) : []).flatMap((ask) => {
    const folders = mailboxes[ask.accountId];
    return folders ? [{ ...ask, junkId: findRole(folders, "junk")?.id }] : [];
  });
  const answers = useQueries({
    queries: asks.map((ask) => ({
      // Not under [accountId]: what every mail action refreshes. Mail before a date stays as it
      // was; a reply or a new contact changes what is asked.
      queryKey: ["first-contact", ask.accountId, ask.address, ask.before],
      queryFn: () => askerOf(client)(ask),
      staleTime: 10 * 60_000,
    })),
  });
  return new Set(
    asks
      .filter((_, index) => answers[index]?.data === false)
      .map((ask) => pickKey(ask.accountId, ask.emailId)),
  );
};

/** The mails of the list (account and mail) that are a first contact, by `pickKey`. */
export const useListFirstContacts = (mails: [string, Parameters<typeof listedMail>[1]][]) =>
  useFirstContacts(mails.map(([accountId, email]) => listedMail(accountId, email)));

/** Whether the open mail is a first contact. */
export const useFirstContact = (accountId: string, mail: Omit<FirstContactMail, "accountId">) =>
  useFirstContacts([{ ...mail, accountId }]).has(pickKey(accountId, mail.id));
