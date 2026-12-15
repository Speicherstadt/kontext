/**
 * „Markiert“ in der Seitenleiste (mail-sidebar-nav.tsx): die Suche nach den markierten Mails des
 * Postfachs über alle Ordner, ohne Papierkorb und Spam, und wie viele es sind. Stalwart legt keinen
 * Ordner mit der Rolle `flagged` an; Kontext zeigt deshalb diesen Eintrag an seiner Stelle.
 */
import { useMemo } from "react";
import type { Mailbox } from "@/jmap/types";
import { flaggedSearch, parseSearch, toEmailFilter } from "@/lib/mail-search";
import { mailboxPath } from "@/lib/mailboxes";
import { useEmailCount, useMailAccounts } from "./queries";

export const useFlagged = (accountId: string, mailboxes: Mailbox[]) => {
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const query = account ? flaggedSearch(account.name) : null;
  // Dieselbe Abfrage wie die Suche, die der Eintrag öffnet: Zahl und Liste stimmen überein.
  const filter = useMemo(() => {
    if (!account || !query || mailboxes.length === 0) return null;
    const search = toEmailFilter(parseSearch(query, ""), {
      label: account.name,
      isPersonal: account.isPersonal,
      mailboxes,
      path: (mailbox) => mailboxPath(mailbox, mailboxes),
      categories: [],
    });
    return search ? { search } : null;
  }, [account, query, mailboxes]);
  const count = useEmailCount(accountId, filter);
  return query ? { query, count: count ?? 0 } : null;
};
