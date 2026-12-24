/**
 * The mailbox a mail is written in goes (src/auth/session.ts), and the mail moves to the own
 * account (mail-core/use-send-account.ts); so does a mail written in the own mailbox as a shared
 * one's address, which went through that mailbox (lib/send-route.ts). Identity ids count per
 * account (RFC 8621 §6), so the sender picked before means nothing there: the own address takes
 * its place, and as the draft stayed in the mailbox that is gone, the mail counts as changed and
 * is saved anew. The same when only the picked address goes from the list of senders: Stalwart
 * takes a shared mailbox's from the own ones, and that answer may come before the new session.
 */
import { useEffect, useRef } from "react";
import type { Identity } from "@/jmap/types";
import { sameAddress } from "@/lib/addresses";
import { type ComposerState, switchSender } from "./composer-state";

export const useSenderAfterMove = ({
  state,
  isGone,
  accountId,
  identities,
  username,
  switchSignature,
}: {
  state: ComposerState;
  isGone: (accountId: string) => boolean;
  /** The account the mail goes out through and its draft lies in. */
  accountId: string;
  identities: Identity[];
  username: string;
  /** Lets the signature follow (composer-signature.ts). */
  switchSignature: (next: Identity) => unknown;
}) => {
  const from = useRef(accountId);
  const picked = useRef<Identity>(undefined);
  useEffect(() => {
    const gone = isGone(from.current);
    const current = gone ? undefined : identities.find(({ id }) => id === state.identityId);
    // Not (yet) picked: nothing to replace. Without any sender the list is still loading.
    if (current || (!gone && !picked.current)) {
      from.current = accountId;
      picked.current = current;
      return;
    }
    if ((gone && from.current === accountId) || !state.initialized.current) return;
    const own = identities.find(({ email }) => sameAddress(email, username)) ?? identities[0];
    if (!own) return;
    from.current = accountId;
    switchSender(state, picked.current, own);
    void switchSignature(own);
    picked.current = own;
    state.setChanges((n) => n + 1);
  }, [isGone, accountId, identities, username, state, switchSignature]);
};
