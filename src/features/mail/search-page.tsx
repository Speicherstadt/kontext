/**
 * Search results over all folders and mailboxes (`/mail/all/search?q=…`), like Gmail: operators,
 * chips for the common filters, the folder of each hit and the words marked. Trash and spam only
 * with `in:papierkorb` / `in:spam`.
 */

import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { composeSource, type MailSearch } from "@/features/mail/search-params";
import { foundInAttachment } from "@/lib/attachment-hit";
import { cn } from "@/lib/cn";
import { dateKey } from "@/lib/jscalendar";
import { lookup } from "@/lib/lookup";
import { sinceDays, toggleToken, tokenize } from "@/lib/mail-search";
import { mailboxName } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { Composer } from "./lazy-composer";
import type { Row } from "./list-frame";
import { MailLayout } from "./mail-layout";
import { MailReader } from "./mail-reader";
import { MailSidebar } from "./mail-sidebar";
import { MergedList } from "./merged-list";
import { useMailAccounts } from "./queries";
import { useSearchSources } from "./search-sources";
import { useCloseGoneMail } from "./use-leave-gone-account";

export const SearchPage = ({ search }: { search: MailSearch }) => {
  useCloseGoneMail(search);
  const own = useMailAccounts().find((account) => account.isPersonal);
  const today = dateKey(new Date());
  const { query, terms, sources, mailboxes } = useSearchSources(search.q ?? "");

  /** The folder a hit lies in, and the words to mark. */
  const decorate = useCallback(
    (row: Row): Row => {
      const list = mailboxes[row.account?.id ?? ""] ?? [];
      const folder = list.find((mailbox) => row.email.mailboxIds[mailbox.id]);
      return {
        ...row,
        folder: folder ? mailboxName(folder) : undefined,
        highlight: terms,
        inAttachment: foundInAttachment(query.words, row.email),
      };
    },
    [mailboxes, terms, query.words],
  );

  const readerAccount = search.account ?? own?.id;
  const composeAccount = search.compose === "new" ? own?.id : readerAccount;

  return (
    <MailLayout
      search={search}
      sidebar={
        own ? (
          <MailSidebar
            accountId={own.id}
            mailbox={undefined}
            open={search.folders}
            view="search"
            query={search.q}
          />
        ) : null
      }
      list={
        <MergedList
          sources={sources}
          search={search}
          title={m.search_title()}
          subtitle={(total) =>
            total === 1 ? m.search_results_one() : m.search_results({ count: total })
          }
          unread={0}
          filters={<SearchChips q={search.q ?? ""} today={today} />}
          empty={m.search_empty()}
          decorate={decorate}
        />
      }
      main={
        search.compose && composeAccount ? (
          <Composer
            key={`${search.compose}-${composeSource(search) ?? search.emails ?? ""}`}
            accountId={composeAccount}
            mode={search.compose}
            sourceEmailId={composeSource(search)}
            forwardIds={search.emails?.split(",")}
            prefill={{ to: search.to }}
          />
        ) : readerAccount ? (
          <MailReader
            accountId={readerAccount}
            emailId={search.email}
            mailboxes={lookup(mailboxes, readerAccount) ?? []}
          />
        ) : null
      }
    />
  );
};

/** One click for the usual filters; they are operators in the search text. */
const SearchChips = ({ q, today }: { q: string; today: string }) => {
  const navigate = useNavigate();
  const tokens = new Set(tokenize(q).map((token) => token.toLowerCase()));
  const month = sinceDays(30, today);
  const chips: [string, () => string][] = [
    ["hat:anhang", m.search_chip_attachment],
    ["ist:ungelesen", m.search_chip_unread],
    ["ist:markiert", m.search_chip_flagged],
    [month, m.search_chip_month],
  ];
  return (
    <nav aria-label="Filter" className="flex flex-wrap gap-1.5">
      {chips.map(([token, label]) => {
        const on = tokens.has(token.toLowerCase());
        return (
          <button
            key={token}
            type="button"
            aria-pressed={on}
            onClick={() =>
              void navigate({
                to: ".",
                search: (prev) => ({ ...prev, q: toggleToken(q, token), email: undefined }),
                replace: true,
              })
            }
            className={cn(
              "tap-area h-7 pointer-coarse:h-9 rounded-full border px-3 text-[13px]",
              on ? "border-fg bg-fg text-bg" : "border-border text-muted hover:text-fg",
            )}
          >
            {label()}
          </button>
        );
      })}
    </nav>
  );
};
