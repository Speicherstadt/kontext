/**
 * A mail list over several accounts: each account keeps its own paged list (the same cache as its
 * folder view, so read/move/delete update everywhere); the lists are merged here in the chosen
 * order (src/lib/mail-sort.ts).
 */
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import type { MailSearch } from "@/features/mail/search-params";
import type { EmailFilter } from "@/jmap/mail";
import { type Feed, mergeFeeds, pinResurfaced } from "@/lib/inboxes";
import type { MailAccount } from "@/lib/mail-accounts";
import { readingOffline } from "@/lib/reading-offline";
import { useThreadView } from "@/mail-core/thread-view";
import { m } from "@/paraglide/messages";
import { useCategoryMap } from "../categories/queries";
import { ListFrame, type Row } from "./list-frame";
import type { DraggedMail } from "./mail-drag";
import { useEmailList } from "./queries";
import { useMailSort } from "./sort-setting";
import type { FetchPlace } from "./use-refresh-mails";

export type Source = { account: MailAccount; filter: EmailFilter };

type Props = {
  sources: Source[];
  search: MailSearch;
  title: string;
  subtitle?: (total: number) => ReactNode;
  /** Am Handy auf dem Knopf zu den Ordnern; ohne Angabe der Titel. */
  accountLabel?: string;
  unread: number;
  /** Die Zeilen nennen den Empfänger statt des Absenders (Gesendet). */
  showRecipient?: boolean;
  /** Nur mir zugewiesene Mails (list-frame.tsx). */
  allMine?: boolean;
  filters?: ReactNode;
  empty?: string;
  /** Adds to each row, e.g. the folder and the words to mark in search results. */
  decorate?: (row: Row) => Row;
  /** Puts the merged rows in another order, e.g. by when they come back from Wiedervorlage. */
  arrange?: (rows: Row[]) => Row[];
  /** Offers the sort menu; off where `arrange` decides the order. */
  sortable?: boolean;
  /** Jede Mail für sich, auch wenn die Liste sonst Unterhaltungen gruppiert (Geplant). */
  single?: boolean;
  dragMail?: (row: Row) => DraggedMail | undefined;
  /** Wo „Jetzt abrufen“ steht, etwa in „Alle Posteingänge“ (#569). */
  fetchPlace?: FetchPlace;
  /** Listed on top under their own heading, e.g. what came back from Wiedervorlage. */
  pinned?: { sources: Source[]; headings: { back: string; rest: string } };
};

export const MergedList = ({
  sources,
  search,
  title,
  subtitle,
  fetchPlace,
  accountLabel = title,
  unread,
  showRecipient = false,
  allMine,
  filters,
  empty,
  decorate,
  arrange,
  sortable,
  single = false,
  dragMail,
  pinned,
}: Props) => {
  const [feeds, setFeeds] = useState<Record<string, Feed | undefined>>({});
  const report = useCallback(
    (accountId: string, feed: Feed) => setFeeds((current) => ({ ...current, [accountId]: feed })),
    [],
  );
  const [pinnedFeeds, setPinnedFeeds] = useState<Record<string, Feed | undefined>>({});
  const reportPinned = useCallback(
    (accountId: string, feed: Feed) =>
      setPinnedFeeds((current) => ({ ...current, [accountId]: feed })),
    [],
  );
  const sort = useMailSort();
  const categoryMap = useCategoryMap();
  const rows = useMemo(() => {
    const categoriesOf = (accountId: string) =>
      (categoryMap[accountId] ?? []).map((category) => category.keyword);
    const listed = mergeFeeds(sources, feeds, sort, categoriesOf);
    const merged = pinned
      ? pinResurfaced(mergeFeeds(pinned.sources, pinnedFeeds), listed, pinned.headings)
      : listed;
    const decorated = decorate ? merged.map(decorate) : merged;
    return arrange ? arrange(decorated) : decorated;
  }, [sources, feeds, decorate, arrange, sort, categoryMap, pinned, pinnedFeeds]);
  const loaded = sources.map(({ account }) => feeds[account.id]);
  const onNearEnd = useCallback(() => {
    for (const feed of Object.values(feeds)) if (feed?.hasMore && !feed.fetching) feed.fetchMore();
  }, [feeds]);
  const reading = readingOffline.use();
  const total = loaded.reduce((sum, feed) => sum + (feed?.total ?? 0), 0);

  return (
    <>
      {sources.map(({ account, filter }) => (
        <FeedSource
          key={account.id}
          accountId={account.id}
          filter={filter}
          single={single}
          report={report}
        />
      ))}
      {pinned?.sources.map(({ account, filter }) => (
        <FeedSource
          key={`pinned-${account.id}`}
          accountId={account.id}
          filter={filter}
          report={reportPinned}
        />
      ))}
      <ListFrame
        title={title}
        subtitle={subtitle?.(total)}
        fetchPlace={fetchPlace}
        accountLabel={accountLabel}
        unread={unread}
        rows={rows}
        isPending={loaded.some((feed) => !feed || feed.pending)}
        isFetchingMore={loaded.some((feed) => feed?.fetching)}
        onNearEnd={onNearEnd}
        search={search}
        showRecipient={showRecipient}
        allMine={allMine}
        isDraft={false}
        filters={filters}
        empty={reading && loaded.some((feed) => feed?.missing) ? m.offline_list_missing() : empty}
        dragMail={dragMail}
        sortable={sortable}
      />
    </>
  );
};

/** Loads one account's list and hands it up; renders nothing. */
const FeedSource = ({
  accountId,
  filter,
  single = false,
  report,
}: {
  accountId: string;
  filter: EmailFilter;
  single?: boolean;
  report: (accountId: string, feed: Feed) => void;
}) => {
  // Search hits stay single mails; the combined folders follow the list setting.
  const grouped = useThreadView() && !single && !("search" in filter);
  const list = useEmailList(accountId, filter, { collapse: grouped, sort: useMailSort() });
  const { data, isPending, hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    report(accountId, {
      emails: data?.pages.flatMap((page) => page.emails) ?? [],
      pending: isPending,
      missing: !isPending && !data,
      hasMore: Boolean(hasNextPage),
      fetching: isFetchingNextPage,
      fetchMore: () => void fetchNextPage(),
      total: data?.pages[0]?.total ?? 0,
    });
  }, [accountId, data, isPending, hasNextPage, isFetchingNextPage, fetchNextPage, report]);
  return null;
};
