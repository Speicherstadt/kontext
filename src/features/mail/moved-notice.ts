/**
 * Der Hinweis nach dem Verschieben. Seit alle Postfächer gleichzeitig in der Seitenleiste stehen,
 * gibt es „Erledigt“ oft mehrmals; geht die Mail in ein anderes Postfach, nennt er es (#554).
 */
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { useMailAccounts } from "./queries";

/** `mailbox`: der Name des Zielpostfachs, null im selben Postfach. */
export const movedNotice = (folder: string, mailbox: string | null): string =>
  mailbox ? m.mail_moved_to_mailbox({ folder, mailbox }) : m.mail_moved({ folder });

/** Der Hinweis für eine Mail aus `from` in den Ordner `folder` von `to`, mit dem Namen der Seitenleiste. */
export const useMovedNotice = () => {
  const accounts = useMailAccounts();
  const own = useOwnAddresses();
  return (from: string, to: string, folder: string): string => {
    const target = from === to ? undefined : accounts.find((account) => account.id === to);
    return movedNotice(folder, target ? own.label(target) : null);
  };
};
