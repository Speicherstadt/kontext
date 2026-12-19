import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchExternalAccount, listExternalAccounts } from "@/external-accounts/api";
import { fetchable } from "@/external-accounts/fetch-now";

export const EXTERNAL_KEY = ["external-accounts"];

/** One's other mailboxes; `data` is null where the server does not offer them. */
export const useExternalAccounts = () =>
  useQuery({
    queryKey: EXTERNAL_KEY,
    queryFn: listExternalAccounts,
    staleTime: 60_000,
    // While a first fetch runs, the numbers change by the second.
    refetchInterval: (query) =>
      query.state.data?.some((account) => account.status === "running") ? 3000 : false,
  });

/** A change to the accounts; the list is loaded again afterwards. */
export const useExternalChange = <T, R>(change: (value: T) => Promise<R>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSettled: () => queryClient.invalidateQueries({ queryKey: EXTERNAL_KEY }),
  });
};

/**
 * „Jetzt abrufen“ für alle weiteren Postfächer auf einmal (#569); die abgeholten Mails kommen per
 * Push in die Liste. Danach lädt die Kontenliste neu: Sie meldet „running“ und den letzten Abruf.
 */
export const useFetchAllNow = () => {
  const { data } = useExternalAccounts();
  const accounts = data ?? [];
  const run = useExternalChange(() =>
    Promise.all(fetchable(accounts).map((account) => fetchExternalAccount(account.id))),
  );
  return { accounts, run };
};
