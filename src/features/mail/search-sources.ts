/** Was eine Suche in jedem Postfach fragt: für die Trefferliste und die Suche über alles. */
import { useMemo } from "react";
import { dateKey } from "@/lib/jscalendar";
import { highlightTerms, parseSearch, toEmailFilter } from "@/lib/mail-search";
import { mailboxPath } from "@/lib/mailboxes";
import { useCategoryMap } from "../categories/queries";
import { useAllMailboxes, useMailAccounts } from "./queries";

export const useSearchSources = (q: string) => {
  const accounts = useMailAccounts();
  const mailboxes = useAllMailboxes();
  const categories = useCategoryMap();
  const today = dateKey(new Date());
  const query = useMemo(() => parseSearch(q, today), [q, today]);
  const terms = useMemo(() => highlightTerms(query), [query]);
  const sources = useMemo(
    () =>
      accounts.flatMap((account) => {
        const list = mailboxes[account.id];
        if (!list) return [];
        const filter = toEmailFilter(query, {
          label: account.name,
          isPersonal: account.isPersonal,
          mailboxes: list,
          path: (mailbox) => mailboxPath(mailbox, list),
          categories: categories[account.id] ?? [],
        });
        return filter ? [{ account, filter: { search: filter } }] : [];
      }),
    [accounts, mailboxes, query, categories],
  );
  return { query, terms, sources, mailboxes };
};
