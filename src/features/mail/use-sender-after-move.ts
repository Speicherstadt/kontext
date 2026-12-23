/**
 * The mailbox a mail is written in goes (src/auth/session.ts), and the mail moves to the own
 * account (mail-core/use-send-account.ts); so does a mail written in the own mailbox as a shared
 * one's address, which went through that mailbox (lib/send-route.ts). Identity ids count per
 * account (RFC 8621 §6), so the sender picked before means nothing there: the own address takes
 * its place, and as the draft stayed in the mailbox that is gone, the mail counts as changed and
 * is saved anew.
 */
import { useEffect, useRef } from "react";
import type { Identity } from "@/jmap/types";
import { sameAddress } from "@/lib/addresses";
import { switchReplyTo } from "@/lib/compose";
import type { ComposerState } from "./composer-state";

export const useSenderAfterMove = ({
  state,
  isGone,
  accountId,
  identities,
  username,
}: {
  state: ComposerState;
  isGone: (accountId: string) => boolean;
  /** The account the mail goes out through and its draft lies in. */
  accountId: string;
  identities: Identity[];
  username: string;
}) => {
  const from = useRef(accountId);
  const picked = useRef<Identity>(undefined);
  useEffect(() => {
    if (!isGone(from.current)) {
      from.current = accountId;
      picked.current = identities.find(({ id }) => id === state.identityId);
      return;
    }
    if (from.current === accountId || !state.initialized.current) return;
    const own = identities.find(({ email }) => sameAddress(email, username)) ?? identities[0];
    if (!own) return;
    from.current = accountId;
    state.setReplyTo(switchReplyTo(state.replyTo, picked.current, own));
    state.setIdentityId(own.id);
    state.setChanges((n) => n + 1);
  }, [isGone, accountId, identities, username, state]);
};
