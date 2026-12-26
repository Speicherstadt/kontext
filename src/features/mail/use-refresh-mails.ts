/**
 * Was Ziehen zum Aktualisieren in der Mail-Liste tut (#783): lädt neu, was von den Postfächern zu
 * sehen ist, und ruft dort, wo „Jetzt abrufen“ steht, auch die weiteren Postfächer ab.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { showsFetchNow } from "@/external-accounts/fetch-now";
import { useFetchAllNow } from "@/external-accounts/queries";
import { m } from "@/paraglide/messages";
import { useMailAccounts } from "./queries";

/** Wo der Knopf „Jetzt abrufen“ steht: im Posteingang (ohne `folderId`) oder in einem Ordner. */
export type FetchPlace = { folderId?: string };

export const useRefreshMails = (place?: FetchPlace) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const mailAccounts = useMailAccounts();
  const { accounts, run } = useFetchAllNow();
  return async () => {
    const reloads = mailAccounts.map(({ id }) =>
      queryClient.invalidateQueries({ queryKey: [id] }, { throwOnError: true }),
    );
    const fetches = place && showsFetchNow(accounts, place.folderId) && !run.isPending;
    const results = await Promise.allSettled([
      ...reloads,
      ...(fetches ? [run.mutateAsync(undefined)] : []),
    ]);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) toast.show(m.common_error({ message: (failed.reason as Error).message }), "error");
  };
};
