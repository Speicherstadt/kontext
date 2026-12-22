/** Setzt die Reihenfolge der anderen Postfächer am eigenen Posteingang (lib/mailbox-order.ts). */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { setMailboxOrder } from "@/jmap/folders";
import type { Mailbox } from "@/jmap/types";
import { withMailboxOrder } from "@/lib/mailbox-order";
import { findRole } from "@/lib/mailboxes";
import { mailboxesKey } from "./accounts";

/** Sofort zu sehen, danach vom Server bestätigt; `ownId` ist das eigene Konto. */
export const useSetMailboxOrder = (ownId: string) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const queryKey = mailboxesKey(ownId);
  return useMutation({
    mutationFn: async (order: string[]) => {
      const inbox = findRole(queryClient.getQueryData<Mailbox[]>(queryKey) ?? [], "inbox");
      if (inbox) await setMailboxOrder(client, ownId, inbox.id, order);
    },
    // Nacheinander: Die letzte Reihenfolge soll auf dem Server auch die letzte sein.
    scope: { id: "mailbox-order" },
    onMutate: (order) => {
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Mailbox[]>(queryKey, (own) => own && withMailboxOrder(own, order));
    },
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });
};
