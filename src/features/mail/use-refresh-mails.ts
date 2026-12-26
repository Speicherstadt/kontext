/**
 * Was Ziehen zum Aktualisieren in der Mail-Liste tut (#783): lädt neu, was von den Postfächern zu
 * sehen ist, und ruft dort, wo „Jetzt abrufen“ steht, auch die weiteren Postfächer ab.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { showsFetchNow } from "@/external-accounts/fetch-now";
import { useFetchAllNow } from "@/external-accounts/queries";
import { isNotMember } from "@/jmap/scheduled";
import { m } from "@/paraglide/messages";
import { useMailAccounts } from "./queries";

/** Was die Mail-Liste und die Ordner daneben zeigen; Kalender oder Kontakte lädt die Geste nicht. */
const SHOWN = ["emails", "mailboxes", "threads", "count", "snoozes", "scheduled", "held"];

/** Wo der Knopf „Jetzt abrufen“ steht: im Posteingang (ohne `folderId`) oder in einem Ordner. */
export type FetchPlace = { folderId?: string };

export const useRefreshMails = (place?: FetchPlace) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const mailAccounts = useMailAccounts();
  const { accounts, run } = useFetchAllNow();
  return async () => {
    const reloads = mailAccounts.flatMap(({ id }) =>
      SHOWN.map((part) =>
        queryClient
          .invalidateQueries({ queryKey: [id, part] }, { throwOnError: true })
          .catch((error: unknown) => {
            // Eine Vertretung darf den Versand nicht sehen; das ist kein Fehler (`useHeldRefused`).
            if (part !== "held" || !isNotMember(error)) throw error;
          }),
      ),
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
