/**
 * Which account a mail is sent from. In a shared mailbox the user is a member of, the mailbox's
 * own address (its identities); a mailbox that was only shared for reading has no identities for
 * the user, so the answer goes out from the own address and lands in the own Sent folder. From
 * the own account, one's other mailboxes (Gmail, GMX, …) are senders too.
 */
import { useMemo } from "react";
import { useIsAccountGone, useSession } from "@/auth/session";
import { externalIdentity } from "@/external-accounts/api";
import { useExternalAccounts } from "@/external-accounts/queries";
import { withOwnReplyTo, withOwnSignature } from "@/lib/compose";
import { useIdentities, useMailAccounts, useMailboxes } from "@/mail-core/accounts";

/** `withExternal`: the composer also offers the other mailboxes, which send through their server. */
export const useSendAccount = (accountId: string, withExternal = false) => {
  const { data: session } = useSession();
  const accounts = useMailAccounts();
  const account = accounts.find((a) => a.id === accountId);
  const own = accounts.find((a) => a.isPersonal);
  const sharedIdentities = useIdentities(accountId);
  // Gone while a mail is being written: at once from the own mailbox, not after the failed tries.
  const gone = useIsAccountGone(accountId);
  // Refused once counts until answered: asked again (a push), the query is pending without an error,
  // and the choice of account, and with it the sender picked, would flip until the next refusal.
  const refused = !sharedIdentities.data && sharedIdentities.errorUpdateCount > 0;
  const mayStay = account?.isPersonal || !(gone || refused);
  const sendAccountId = mayStay ? accountId : (own?.id ?? accountId);
  const { data: stalwartIdentities = [] } = useIdentities(sendAccountId);
  const { data: external, isPending: externalPending } = useExternalAccounts();
  const { data: mailboxes = [] } = useMailboxes(sendAccountId);
  const { data: ownIdentities = [], isPending: ownPending } = useIdentities(own?.id ?? accountId);
  const myName =
    ownIdentities.find((i) => i.email.toLowerCase() === session?.username.toLowerCase())?.name ??
    "";
  const identities = useMemo(() => {
    if (sendAccountId !== own?.id)
      return withOwnSignature(withOwnReplyTo(stalwartIdentities, ownIdentities), ownIdentities);
    if (!withExternal || !external?.length) return stalwartIdentities;
    const login = stalwartIdentities.find(
      (i) => i.email.toLowerCase() === session?.username.toLowerCase(),
    );
    return [
      ...stalwartIdentities,
      ...external.map((account) => externalIdentity(account, login ?? stalwartIdentities[0])),
    ];
  }, [
    stalwartIdentities,
    ownIdentities,
    external,
    withExternal,
    sendAccountId,
    own?.id,
    session?.username,
  ]);
  // The composer picks its sender once: with the other mailboxes still loading, a reply to a
  // mail fetched from Gmail (or a draft written as that address) would get the wrong one.
  // In a shared mailbox, the default „Antwort an“ and the signature come from the own identities too.
  const sendersReady = (!withExternal || !externalPending) && !ownPending;
  return { account, own, sendAccountId, identities, mailboxes, myName, sendersReady };
};
