/**
 * Stalwart's push (src/jmap/push.ts) for the open views: new mail, another device, a colleague in a
 * shared mailbox, something shared or taken back.
 */
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useClient } from "@/auth/auth";
import { applySession, SESSION_KEY } from "@/auth/session";
import type { Session } from "@/jmap/client";
import { type StateChange, subscribeToChanges } from "@/jmap/push";

/**
 * The changed accounts are fetched again. A share given, changed or taken back is told in the own
 * account only (`ShareNotification`, crates/common/src/storage/transaction.rs), while the rights
 * stand on the other's folders and calendars: then the others' accounts too.
 */
export const applyStateChange = (queryClient: QueryClient, changed: StateChange): void => {
  const shares = Object.values(changed).some((types) => "ShareNotification" in types);
  const known = queryClient.getQueryData<Session>(SESSION_KEY)?.accounts ?? {};
  const accountIds = new Set([...Object.keys(changed), ...(shares ? Object.keys(known) : [])]);
  for (const accountId of accountIds) {
    void queryClient.invalidateQueries({ queryKey: [accountId] });
  }
};

/** Server changes refresh the views; accounts that come or go with a new session show at once. */
export const usePush = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  useEffect(
    () => client.onSessionChange((session) => applySession(queryClient, session)),
    [client, queryClient],
  );
  useEffect(
    () =>
      subscribeToChanges(
        client,
        (changed) => applyStateChange(queryClient, changed),
        // What arrived before the stream was up: the lists and the folders' counts again.
        () => {
          void queryClient.invalidateQueries({
            predicate: (query) =>
              query.queryKey[1] === "emails" || query.queryKey[1] === "mailboxes",
          });
        },
      ),
    [client, queryClient],
  );
};
