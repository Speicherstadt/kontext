/**
 * The middle column's frame: title, search, filter and the virtualized rows. The data comes from
 * one folder (`MessageList`) or from a folder of all accounts (`CombinedList`).
 */
import { Link, useParams } from "@tanstack/react-router";
import type { Virtualizer } from "@tanstack/react-virtual";
import { Users } from "lucide-react";
import { type ReactNode, type RefObject, useRef } from "react";
import { flushSync } from "react-dom";
import { SelectButton } from "@/components/select-button";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Loading, PlaceholderRows } from "@/components/ui/placeholder";
import { useShortcuts } from "@/components/use-shortcuts";
import type { MailSearch } from "@/features/mail/search-params";
import { DeviceOffer } from "@/features/notifications/device-offer";
import { usePictureOf } from "@/features/photos/queries";
import type { EmailSummary } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { type MailAccount, mailboxNotice } from "@/lib/mail-accounts";
import { addressBadge } from "@/lib/own-addresses";
import { anyScheduled, groupsOf, pickKey } from "@/lib/selection";
import { useListFirstContacts } from "@/mail-core/first-contact";
import { useBadgeAddresses } from "@/mail-core/own-addresses";
import { useThreadView } from "@/mail-core/thread-view";
import { m } from "@/paraglide/messages";
import { useFileDrop } from "./eml-import";
import { ListHeading, UnreadText } from "./list-heading";
import { isOpen, useListKeys, useListPicks } from "./list-picks";
import { useListScroll } from "./list-scroll";
import type { DraggedMail } from "./mail-drag";
import { MessageRow } from "./message-row";
import { PhoneBar } from "./phone-bar";
import { useAllMailboxes, useMailAccounts } from "./queries";
import { useRowMenu } from "./row-menu";
import { SearchBox, type SearchBoxHandle } from "./search-box";
import { SelectionBar } from "./selection-bar";
import { SortMenu } from "./sort-menu";
import { useSwipeAction } from "./swipe-action";
import { rowKey } from "./use-rows-virtualizer";
import { useThreadInfo } from "./use-thread-info";

/**
 * A mail in the list. `account` is set in the combined lists (`label` empty for the own account,
 * which needs no badge); search results also name their `folder` and the words to `highlight`.
 */
export type Row = {
  email: EmailSummary;
  /** `title` explains the badge, e.g. "Gemeinsames Postfach info@…". */
  account?: { id: string; label: string; title?: string };
  folder?: string;
  highlight?: string[];
  /** A search hit found only in an attachment (lib/attachment-hit.ts). */
  inAttachment?: boolean;
  /** Still held by the server, to go out then (ISO). */
  sendAt?: string;
  /** On Wiedervorlage, back in the inbox then (ISO). */
  snoozedUntil?: string;
  /** A heading above the row, where a part of the list begins ("Wieder vorgelegt"). */
  section?: string;
};

/** Das gemeinsame Postfach neben dem Titel einer Liste. */
export const SharedMailbox = ({ account }: { account: MailAccount }) => (
  // Inline, not flex: a long address is cut with "…" like the rest of the title.
  <span title={mailboxNotice(account)}>
    <Users size={14} aria-hidden="true" className="mr-1 inline align-[-2px]" />
    {account.name}
  </span>
);

type Props = {
  title: string;
  /** Next to the title, e.g. the shared mailbox's address. */
  subtitle?: ReactNode;
  /** Shown on the phone's folder button. */
  accountLabel: string;
  unread: number;
  rows: Row[];
  isPending: boolean;
  isFetchingMore: boolean;
  onNearEnd: () => void;
  search: MailSearch;
  showRecipient: boolean;
  isDraft: boolean;
  /** Instead of "Alle / Ungelesen", e.g. the search's chips. */
  filters?: ReactNode;
  /** Shown when the list is empty. */
  empty?: string;
  /** An action for the whole folder below the filters, e.g. "Papierkorb leeren". */
  folderAction?: ReactNode;
  /** A small button next to the sorting, e.g. "Jetzt abrufen" (#569). */
  titleAction?: ReactNode;
  /** A small button at the end of the filters' row, e.g. "E-Mails importieren". */
  listAction?: ReactNode;
  /** Files dropped onto the list (.eml to import); without it the list takes no files. */
  onDropFiles?: (files: File[]) => void;
  /** What dragging a row carries onto a folder; rows without it cannot be dragged. */
  dragMail?: (row: Row) => DraggedMail | undefined;
  /** The open folder, for actions on picked mails; none in combined lists. */
  folderId?: string;
  inJunk?: boolean;
  /** Nur mir zugewiesene Mails: Die Zeilen heben das dann nicht einzeln hervor. */
  allMine?: boolean;
  /** Whether the list follows the sort choice; Wiedervorlage and "Geplant" keep their own order. */
  sortable?: boolean;
};

/** "Alle / Ungelesen" and the like: each chip sets part of the search. */
export const FilterChips = ({
  options,
}: {
  options: { label: string; on: boolean; set: Partial<MailSearch> }[];
}) => (
  // One line each ("Mir zugewiesen" broke in two); a narrow list scrolls the chips instead.
  <nav
    aria-label="Filter"
    className="flex min-w-0 max-w-full gap-1 self-start overflow-x-auto rounded-[10px] bg-subtle p-1 [scrollbar-width:none]"
  >
    {options.map((option) => (
      <Link
        key={option.label}
        to="."
        search={(prev) => ({ ...prev, ...option.set })}
        // Sonst hält der Router „Alle“ auch bei „Ungelesen“ für aktiv und setzt aria-current selbst.
        activeOptions={{ explicitUndefined: true }}
        aria-current={option.on ? "page" : undefined}
        className={cn(
          "tap-area flex h-7 pointer-coarse:h-9 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-[13px] no-underline",
          option.on ? "bg-bg text-fg shadow-sm" : "text-muted",
        )}
      >
        {option.label}
      </Link>
    ))}
  </nav>
);

type Picks = ReturnType<typeof useListPicks>;

/** Titel, Zahlen, Sortieren und „Auswählen“; `min-h-7`, damit die Leiste auch bei großer Schrift passt. */
const ListTitle = ({ props, picks }: { props: Props; picks: Picks }) => {
  const { rows, title, subtitle, unread, sortable = true } = props;
  return (
    <div className="flex min-h-7 items-baseline justify-between gap-1 md:gap-2">
      <ListHeading title={title} subtitle={subtitle} unread={unread} />
      <div className="flex shrink-0 items-center gap-1 self-center md:gap-2">
        <UnreadText count={unread} />
        {props.titleAction}
        {sortable ? <SortMenu /> : null}
        {rows.length ? <SelectButton onStart={() => picks.setSelecting(true)} /> : null}
      </div>
    </div>
  );
};

/** Am Handy hat der Kopf keinen eigenen Kasten; den Abstand trägt dann jede Zeile selbst. */
const PHONE_PART = "max-md:px-4 max-md:pt-3";

type HeaderProps = {
  props: Props;
  picks: Picks;
  showBar: boolean;
  searchRef: RefObject<SearchBoxHandle | null>;
};

const ListHeader = ({ props, picks, showBar, searchRef }: HeaderProps) => {
  const { rows, search, filters, listAction } = props;
  const chips = filters ?? (
    <FilterChips
      options={[
        { label: m.mail_filter_all(), on: !search.unread, set: { unread: undefined } },
        { label: m.mail_filter_unread(), on: Boolean(search.unread), set: { unread: true } },
      ]}
    />
  );
  return (
    // Am Handy ohne eigenen Kasten: Die Leiste bleibt so über die ganze Liste oben stehen (#604).
    <header className="flex flex-col gap-3 px-4 pt-3 pb-3 max-md:contents md:pt-4">
      <PhoneBar accountLabel={props.accountLabel} />
      {/* Die Leiste liegt über Titel und Suche: Die Zeilen bleiben stehen, der nächste Klick trifft. */}
      <div
        className={cn(
          "grid *:col-start-1 *:row-start-1",
          PHONE_PART,
          // 1 px höher: Bei krummer Pixeldichte schiene sonst ein Streifen der Zeilen durch.
          // `scroll-mt` hebt für die Leiste selbst das `scroll-pt` des Rahmens auf: Ein Tipp auf einen
          // ihrer Knöpfe verschöbe sonst die Liste.
          showBar &&
            "max-md:sticky max-md:-top-px max-md:z-10 max-md:bg-bg max-md:shadow-[0_1px_0_var(--border)] max-md:[&_*]:-scroll-mt-28",
        )}
      >
        <div className={cn("flex min-w-0 flex-col gap-3", showBar && "invisible")}>
          <ListTitle props={props} picks={picks} />
          <SearchBox ref={searchRef} key={search.q ?? ""} initial={search.q} />
        </div>
        {showBar ? (
          <SelectionBar
            picked={picks.picked}
            allPicked={picks.picked.length === rows.length && rows.length > 0}
            onPickAll={picks.pickAll}
            onClear={picks.clear}
            onLeave={picks.leave}
            folderId={props.folderId}
            inJunk={props.inJunk ?? false}
            isDraft={props.isDraft}
            query={search.q}
          />
        ) : null}
      </div>
      {/* Leer (`filters` ohne Einträge) nehmen die Zeilen keinen Platz ein. */}
      <div
        className={cn(
          "flex empty:hidden",
          listAction ? "items-center justify-between gap-2" : "flex-col",
          PHONE_PART,
        )}
      >
        {chips}
        {listAction}
      </div>
      <div className={cn("flex flex-col empty:hidden", PHONE_PART)}>{props.folderAction}</div>
      {/* Der Abstand nach unten, den am Handy der Kasten nicht trägt. */}
      <div className="h-3 md:hidden" />
    </header>
  );
};

type RowsProps = {
  props: Props;
  picks: Picks;
  showBar: boolean;
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  accountOf: (row: Row) => string;
  info: ReturnType<typeof useRowInfo>;
  menuFor: (row: Row) => ReactNode;
};

/**
 * What each row shows besides its mail: answers, conversations, photos, shared, the own address it
 * went to, a first contact; and swiping.
 */
const useRowInfo = (rows: Row[], accountOf: (row: Row) => string, folderId?: string) => {
  const grouped = useThreadView();
  const swipe = useSwipeAction(folderId);
  const mailboxes = useAllMailboxes();
  const isScheduled = (row: Row) =>
    anyScheduled(groupsOf([{ accountId: accountOf(row), email: row.email }], folderId), mailboxes);
  const threads = useThreadInfo(rows, accountOf, grouped);
  // Once for the list, not per row: it loads the address books.
  const pictureOf = usePictureOf();
  const addressesOf = useBadgeAddresses();
  const personal = new Set(
    useMailAccounts()
      .filter((account) => account.isPersonal)
      .map((account) => account.id),
  );
  const firstContacts = useListFirstContacts(rows.map((row) => [accountOf(row), row.email]));
  return { ...threads, swipe, isScheduled, pictureOf, personal, addressesOf, firstContacts };
};

/** The rows the virtualizer shows, each with its heading where a part of the list begins. */
const ListRows = ({ props, picks, showBar, virtualizer, accountOf, info, menuFor }: RowsProps) => {
  const { rows, title, search, dragMail } = props;
  const { swipe, isScheduled, answers, groups, pictureOf, personal, addressesOf, firstContacts } =
    info;
  return (
    <ul
      aria-label={title}
      className="relative m-0 list-none p-0"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((item) => {
        const row = rows[item.index]!;
        const key = pickKey(accountOf(row), row.email.id);
        return (
          <li
            key={rowKey(row)}
            data-index={item.index}
            ref={virtualizer.measureElement}
            className="absolute inset-x-0"
            style={{ transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)` }}
          >
            {row.section ? (
              <h2 className="m-0 px-3 pt-3 pb-1 text-[12px] font-medium text-muted">
                {row.section}
              </h2>
            ) : null}
            <MessageRow
              row={row}
              active={isOpen(row, search)}
              showRecipient={props.showRecipient}
              isDraft={props.isDraft}
              drag={dragMail?.(row)}
              selecting={showBar}
              selected={picks.selected.has(key)}
              onPick={(shift) => picks.pick(key, shift)}
              onOpen={() => picks.opened(key)}
              answer={answers.get(key)}
              group={groups.get(key)}
              overdue={info.overdue.get(key)}
              shared={!personal.has(accountOf(row))}
              allMine={props.allMine}
              addressedTo={
                props.showRecipient ? null : addressBadge(row.email, addressesOf(accountOf(row)))
              }
              firstContact={firstContacts.has(key)}
              pictureOf={pictureOf}
              onSwipe={(action) => swipe(accountOf(row), row.email, action, groups.get(key))}
              scheduled={isScheduled(row)}
              menu={menuFor(row)}
            />
          </li>
        );
      })}
    </ul>
  );
};

export const ListFrame = (props: Props) => {
  const { rows, search, isPending, title } = props;
  const fileDrop = useFileDrop(props.onDropFiles);
  // Combined lists name each row's account; a folder's list is the route's account.
  const routeAccount = useParams({ strict: false }).accountId ?? "";
  const accountOf = (row: Row) => row.account?.id ?? routeAccount;
  const picks = useListPicks(
    rows,
    accountOf,
    JSON.stringify([title, search.q, search.unread, search.assigned]),
    search.email && pickKey(search.account ?? routeAccount, search.email),
  );
  const showBar = picks.selecting || picks.picked.length > 0;
  // Also with the focus on the box just ticked.
  useShortcuts({ esc: showBar ? picks.clear : undefined }, { onCheckbox: true });
  const searchRef = useRef<SearchBoxHandle>(null);
  const { contentRef, virtualizer } = useListScroll(
    rows,
    picks,
    props.onNearEnd,
    JSON.stringify([routeAccount, props.folderId, title, search.q, search.unread, search.assigned]),
  );
  const info = useRowInfo(rows, accountOf, props.folderId);
  const pickOpen = (row: Row) => picks.pick(pickKey(accountOf(row), row.email.id), false);
  const onOpen = (row: Row) => picks.opened(pickKey(accountOf(row), row.email.id));
  const rowMenu = useRowMenu(picks, accountOf, {
    folderId: props.folderId,
    inJunk: props.inJunk ?? false,
    isDraft: props.isDraft,
  });
  const onSearch = () => {
    // Die Leiste verdeckt das Suchfeld; erst ohne sie nimmt es den Fokus an.
    flushSync(picks.clear);
    searchRef.current?.focus();
  };
  useListKeys({ ...props, from: picks.start, virtualizer, onSearch, pickOpen, onOpen });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={picks.frameRef}
        data-list-scroller
        className={cn(
          "min-h-0 flex-1 max-md:overflow-y-auto",
          // Was den Fokus bekommt, rückt unter die stehende Leiste statt dahinter.
          showBar && "max-md:scroll-pt-28",
        )}
      >
        <div ref={contentRef} className="relative flex flex-col max-md:min-h-full md:h-full">
          <ListHeader props={props} picks={picks} showBar={showBar} searchRef={searchRef} />
          <DeviceOffer />
          <div
            ref={picks.listRef}
            {...fileDrop}
            className="flex-1 rounded-lg px-2 pb-3 md:min-h-0 md:overflow-y-auto data-[drop-over]:bg-hover data-[drop-over]:ring-1 data-[drop-over]:ring-accent data-[drop-over]:ring-inset"
          >
            {isPending ? (
              <Loading>
                <PlaceholderRows />
              </Loading>
            ) : rows.length === 0 ? (
              <p className="px-3 py-6 text-[14px] text-muted">{props.empty ?? m.mail_empty()}</p>
            ) : (
              <ListRows
                props={props}
                picks={picks}
                showBar={showBar}
                virtualizer={virtualizer}
                accountOf={accountOf}
                info={info}
                menuFor={rowMenu.menuFor}
              />
            )}
            {props.isFetchingMore ? (
              <p className="px-3 py-2 text-[13px] text-muted">{m.common_loading()}</p>
            ) : null}
          </div>
        </div>
      </div>
      {rowMenu.dialog}
      <TabBar />
    </div>
  );
};
