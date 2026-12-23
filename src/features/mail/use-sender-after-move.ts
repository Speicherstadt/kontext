/**
 * The mailbox a mail is written in goes (src/auth/session.ts), and the mail moves to the own
 * account (mail-core/use-send-account.ts). Identity ids count per account (RFC 8621 §6), so the
 * sender picked before means nothing there: the own address takes its place, and as the draft
 * stayed in the mailbox that is gone, the mail counts as changed and is saved anew.
 */
import { useEffect, useRef } from "react";
import type { Identity } from "@/jmap/types";
import { sameAddress } from "@/lib/addresses";
import type { ComposerState } from "./composer-state";

export const useSenderAfterMove = ({
  state,
  gone,
  sendAccountId,
  identities,
  username,
}: {
  state: ComposerState;
  gone: boolean;
  sendAccountId: string;
  identities: Identity[];
  username: string;
}) => {
  const from = useRef(sendAccountId);
  useEffect(() => {
    if (!gone) from.current = sendAccountId;
    if (from.current === sendAccountId || !state.initialized.current) return;
    const own = identities.find(({ email }) => sameAddress(email, username)) ?? identities[0];
    if (!own) return;
    from.current = sendAccountId;
    state.setIdentityId(own.id);
    state.setChanges((n) => n + 1);
  }, [gone, sendAccountId, identities, username, state]);
};
