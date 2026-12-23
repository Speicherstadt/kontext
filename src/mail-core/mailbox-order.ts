/** Setzt die Reihenfolge der anderen Postfächer am eigenen Posteingang (lib/mailbox-order.ts). */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { setMailboxOrder } from "@/jmap/folders";
import { listMailboxes } from "@/jmap/mail";
import type { Mailbox } from "@/jmap/types";
import { withMailboxOrder } from "@/lib/mailbox-order";
import { findRole } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { mailboxesKey } from "./accounts";

/** Sofort zu sehen, danach vom Server bestätigt; `ownId` ist das eigene Konto. */
export const useSetMailboxOrder = (ownId: string) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const queryKey = mailboxesKey(ownId);
  const mutationKey = [ownId, "mailbox-order"];
  return useMutation({
    mutationKey,
    mutationFn: async (order: string[]) => {
      // Holt die Ordner, wenn sie noch fehlen: `onMutate` hat ein laufendes Laden abgebrochen.
      const own = await queryClient.ensureQueryData({
        queryKey,
        queryFn: () => listMailboxes(client, ownId),
      });
      const inbox = findRole(own, "inbox");
      if (!inbox) throw new Error(m.mail_mailbox_order_no_inbox());
      await setMailboxOrder(client, ownId, inbox.id, order);
    },
    // Nacheinander: Die letzte Reihenfolge soll auf dem Server auch die letzte sein.
    scope: { id: "mailbox-order" },
    onMutate: (order) => {
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Mailbox[]>(queryKey, (own) => own && withMailboxOrder(own, order));
    },
    // Erst nach dem letzten wartenden Schritt, sonst spränge die Liste zurück. Ohne darauf zu warten:
    // Gespeichert ist schon.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1)
        void queryClient.invalidateQueries({ queryKey });
    },
  });
};
