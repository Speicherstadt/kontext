/**
 * Leaves what is open of a mailbox that is gone while someone looks at it (a deputy's access taken
 * back, src/auth/session.ts). A mail being written stays open: it is the person's own work, and it
 * goes out from their own mailbox (mail-core/use-send-account.ts); closing it leaves then.
 */
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { usePersonalAccountId } from "@/account/queries";
import { useIsMailboxGone } from "@/mail-core/accounts";
import type { MailSearch } from "./search-params";

/** A folder or list of the mailbox: on to the own inbox. Tells whether the mailbox is gone. */
export const useLeaveGoneMailbox = (accountId: string | undefined, search: MailSearch): boolean => {
  const navigate = useNavigate();
  const ownId = usePersonalAccountId();
  const gone = useIsMailboxGone(accountId);
  const composing = Boolean(search.compose);
  useEffect(() => {
    if (!gone || composing || !ownId) return;
    void navigate({
      to: "/mail/$accountId/$mailboxId",
      params: { accountId: ownId, mailboxId: "inbox" },
      replace: true,
    });
  }, [gone, composing, ownId, navigate]);
  return gone;
};

/** A mail of the mailbox, open in a list over all of them: the list stays, the mail closes. */
export const useCloseGoneMail = (search: MailSearch): void => {
  const navigate = useNavigate();
  const gone = useIsMailboxGone(search.account);
  const composing = Boolean(search.compose);
  useEffect(() => {
    if (!gone || composing) return;
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, account: undefined, email: undefined }),
      replace: true,
    });
  }, [gone, composing, navigate]);
};
