/**
 * The JMAP session (accounts, capabilities): loaded once per sign-in, and replaced when the client
 * hears of another one, as when a colleague shares something or takes it back (features/live/use-push.ts).
 */
import { type QueryClient, useQuery } from "@tanstack/react-query";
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
export const useIsAccountGone = (accountId: string | undefined): boolean => {
  const { data: session } = useSession();
  return Boolean(session && accountId && !(accountId in session.accounts));
};

/** What Kontext's server keeps per mailbox and answers for all of them at once. */
const PER_MAILBOX: readonly unknown[] = ["tasks", "categories", "snippets"];

/** Whether the key names one of the accounts, also inside a list (features/contacts/contact-tasks.tsx). */
const namesOne = (key: unknown, ids: string[]): boolean =>
  Array.isArray(key) ? key.some((part) => namesOne(part, ids)) : ids.some((id) => id === key);

/**
 * Shows a new session: accounts come and go with it. What was loaded of an account that is gone
 * leaves the page's memory; what Kontext keeps per mailbox and the people and shared mailboxes
 * are asked for again.
 */
export const applySession = (queryClient: QueryClient, session: Session): void => {
  const before = queryClient.getQueryData<Session>(SESSION_KEY);
  queryClient.setQueryData(SESSION_KEY, session);
  const gone = Object.keys(before?.accounts ?? {}).filter((id) => !(id in session.accounts));
  queryClient.removeQueries({
    predicate: ({ queryKey }) => namesOne(queryKey, gone),
  });
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => PER_MAILBOX.includes(queryKey[0]) || queryKey[1] === "principals",
  });
  void queryClient.invalidateQueries({ queryKey: ["documents", "mailboxes"] });
};
