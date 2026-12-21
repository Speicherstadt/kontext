/**
 * In welcher Reihenfolge die anderen Postfächer stehen (info@, rechnung@ …): je Person auf
 * Kontexts Server (/api/mailbox-order, server/mailbox-order/), damit sie auf allen Geräten gilt.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const KEY = ["mailbox-order"];

const send = async (accountIds?: string[]): Promise<string[]> => {
  const response = await fetch("/api/mailbox-order", {
    credentials: "same-origin",
    ...(accountIds && {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accountIds }),
    }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    accountIds?: string[];
    error?: string;
  };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result.accountIds ?? [];
};

/** Die gewählte Reihenfolge; leer, solange nichts umsortiert ist. */
export const useMailboxOrder = (): string[] =>
  useQuery({ queryKey: KEY, queryFn: () => send() }).data ?? [];

/** Setzt die Reihenfolge; sofort zu sehen, danach vom Server bestätigt. */
export const useSetMailboxOrder = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accountIds: string[]) => send(accountIds),
    // Nacheinander: Die letzte Reihenfolge soll auf dem Server auch die letzte sein.
    scope: { id: "mailbox-order" },
    onMutate: (accountIds) => {
      void queryClient.cancelQueries({ queryKey: KEY });
      queryClient.setQueryData(KEY, accountIds);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
};
