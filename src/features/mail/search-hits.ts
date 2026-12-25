/** Die neuesten Mails zu einem Suchtext aus allen Postfächern, für die Suche über alles. */
import { useQueries } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { queryEmails } from "@/jmap/mail";
import { gaveNoAnswer } from "@/lib/query-answer";
import { useMailAccountState, useMailboxesUnanswered } from "@/mail-core/accounts";
import { useSearchSources } from "./search-sources";

/** Fragt nichts, solange `text` leer ist. */
export const useMailHits = (text: string, limit: number) => {
  const client = useClient();
  const { accounts, ready } = useMailAccountState();
  const unanswered = useMailboxesUnanswered();
  const { sources, mailboxes, terms } = useSearchSources(text);
  const results = useQueries({
    queries: sources.map(({ account, filter: { search } }) => ({
      queryKey: [account.id, "emails", "hits", search, limit],
      // `where` statt `search`: ohne die Textausschnitte der Trefferliste, die hier niemand sieht.
      queryFn: () => queryEmails(client, account.id, { where: search }, 0, limit),
      enabled: text !== "",
    })),
  });
  const hits = sources
    .flatMap(({ account }, index) =>
      (results[index]?.data?.emails ?? []).map((email) => ({
        account,
        email,
        /** Der Ordner, in dem sie liegt. */
        folder: mailboxes[account.id]?.find(({ id }) => email.mailboxIds[id]),
      })),
    )
    .sort((a, b) => b.email.receivedAt.localeCompare(a.email.receivedAt));
  return {
    hits: hits.slice(0, limit),
    terms,
    total: results.reduce((sum, { data }) => sum + (data?.total ?? 0), 0),
    isFetching:
      !ready ||
      accounts.some(({ id }) => !mailboxes[id]) ||
      results.some(({ isFetching }) => isFetching),
    noAnswer: unanswered || results.some(gaveNoAnswer),
  };
};
