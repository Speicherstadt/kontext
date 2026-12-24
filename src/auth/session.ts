/**
 * The JMAP session (accounts, capabilities): loaded once per sign-in, and replaced when the client
 * hears of another one, as when a colleague shares something or takes it back (features/live/use-push.ts).
 */
import { type QueryClient, type QueryKey, useQuery } from "@tanstack/react-query";
import type { Session } from "@/jmap/client";
import { useClient } from "./auth";

export const SESSION_KEY = ["session"];

export const useSession = () => {
  const client = useClient();
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => client.getSession(),
    staleTime: Number.POSITIVE_INFINITY,
  });
};

/** Whether the session does not hold this account (any more): nobody shares it with the person. */
export const isAccountGone = (
  session: Session | undefined,
  accountId: string | undefined,
): boolean => Boolean(session && accountId && !(accountId in session.accounts));

export const useIsAccountGone = (accountId: string | undefined): boolean =>
  isAccountGone(useSession().data, accountId);

/** What Kontext's server keeps per mailbox and answers for all of them at once. */
const PER_MAILBOX: readonly unknown[] = ["tasks", "categories", "snippets"];

/** Whether the key names one of the accounts, also inside a list (features/contacts/contact-tasks.tsx). */
const namesOne = (key: unknown, ids: string[]): boolean =>
  Array.isArray(key) ? key.some((part) => namesOne(part, ids)) : ids.some((id) => id === key);

/**
 * Whether the query belongs to one of the accounts in `gone`. A key that starts with an account
 * (`known`) is that account's alone: ids count per account (RFC 8620 §1.2), so its folder or
 * address book may well be called like the account that is gone. Only the busy times name people
 * there (features/calendar/availability-queries.ts), and a person's id is that of their account.
 */
const belongsTo = (queryKey: QueryKey, gone: string[], known: string[]): boolean =>
  known.some((id) => id === queryKey[0])
    ? namesOne(queryKey[0], gone) || (queryKey[1] === "availability" && namesOne(queryKey[2], gone))
    : namesOne(queryKey, gone);

/**
 * Shows a new session: accounts come and go with it. What was loaded of an account that is gone
 * leaves the page's memory; what Kontext keeps per mailbox, the people and shared mailboxes, and
 * the senders (a member's own ones include the shared mailbox's address) are asked for again.
 */
export const applySession = (queryClient: QueryClient, session: Session): void => {
  const before = queryClient.getQueryData<Session>(SESSION_KEY);
  queryClient.setQueryData(SESSION_KEY, session);
  const known = Object.keys(before?.accounts ?? {});
  const gone = known.filter((id) => !(id in session.accounts));
  queryClient.removeQueries({
    predicate: ({ queryKey }) => belongsTo(queryKey, gone, known),
  });
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      PER_MAILBOX.includes(queryKey[0]) ||
      queryKey[1] === "principals" ||
      queryKey[1] === "identities",
  });
  void queryClient.invalidateQueries({ queryKey: ["documents", "mailboxes"] });
};
