/**
 * New mail, events and contacts in accounts a colleague shares. Stalwart's push leaves these out
 * (src/jmap/shared-states.ts), so the app asks for their states now and then and loads an account
 * again only when one changed. Without such an account it asks nothing.
 */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useSession } from "@/auth/session";
import { fetchStates, type SharedStates, unpushedAccounts } from "@/jmap/shared-states";

/** How often the app asks while its tab shows; a hidden tab rests (TanStack Query's default). */
export const SHARED_POLL_MS = 30_000;
/** Coming back to the tab asks at once, unless the last answer is younger than this. */
const RETURN_AFTER_MS = 5_000;
/** After failures the pause doubles from `SHARED_POLL_MS` up to this. */
const MAX_PAUSE_MS = 5 * 60_000;

/** A kind taken back (null) is no news: the new session clears it away. */
const isSame = (known: SharedStates[string], states: SharedStates[string]): boolean =>
  Object.entries(states).every(([type, state]) => state === null || state === known[type]);

/**
 * Loads the changed accounts again. When the states were not known before, only what was loaded
 * before they were asked for: a change since then would otherwise go unnoticed.
 */
const refreshChanged = (
  queryClient: QueryClient,
  before: SharedStates | undefined,
  now: SharedStates,
  askedAt: number,
): void => {
  for (const [accountId, states] of Object.entries(now)) {
    const known = before?.[accountId];
    if (known && isSame(known, states)) continue;
    void queryClient.invalidateQueries({
      queryKey: [accountId],
      predicate: ({ state }) => Boolean(known) || state.dataUpdatedAt < askedAt,
    });
  }
};

export const useSharedAccounts = (): void => {
  const client = useClient();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const accountIds = session ? unpushedAccounts(session) : [];
  // With the session's state: it changes when an account shares another kind, and then every kind
  // is asked for again. An account taken back leaves with it, a running retry included.
  const queryKey = ["shared-states", session?.state, accountIds];
  useQuery({
    queryKey,
    queryFn: async () => {
      const askedAt = Date.now();
      const before = queryClient.getQueryData<SharedStates>(queryKey);
      const now = await fetchStates(client, accountIds, before);
      refreshChanged(queryClient, before, now, askedAt);
      return now;
    },
    enabled: accountIds.length > 0,
    refetchInterval: SHARED_POLL_MS,
    refetchOnWindowFocus: true,
    staleTime: RETURN_AFTER_MS,
    retry: true,
    retryDelay: (failures) => Math.min(SHARED_POLL_MS * 2 ** failures, MAX_PAUSE_MS),
    // Nothing shows the states: the app need not render with every answer.
    notifyOnChangeProps: [],
  });
};
