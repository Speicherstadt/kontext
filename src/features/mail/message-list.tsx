/** The middle column for one folder of one account. */
import { useCallback, useMemo } from "react";
import { usePersonalAccountId } from "@/account/queries";
import type { MailSearch } from "@/features/mail/search-params";
import type { Mailbox } from "@/jmap/types";
import { acceptsImport } from "@/lib/eml-import";
import { bySendTime, bySnooze, pinResurfaced, resurfacedFilter } from "@/lib/inboxes";
import { lastingId, mailKey } from "@/lib/mail-id";
import { mailboxName, mailboxRights } from "@/lib/mailboxes";
import { readingOffline } from "@/lib/reading-offline";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { useThreadView } from "@/mail-core/thread-view";
import { m } from "@/paraglide/messages";
import { TrashActions } from "../deleted-items/trash-actions";
import { useSendTimes } from "../scheduled/queries";
import { RESURFACED, useSnoozes } from "../snooze/queries";
import { EmlImportButton, useEmlImport } from "./eml-import";
import { canEmpty, EmptyFolder } from "./empty-folder";
import { FetchNowButton } from "./fetch-now-button";
import { FilterChips } from "./filter-chips";
import { ListFrame, type Row, SharedMailbox } from "./list-frame";
import { useEmailList, useHeldMails, useMailAccounts } from "./queries";
import { useMailSort } from "./sort-setting";

type Props = { accountId: string; mailbox: Mailbox; search: MailSearch };

/** The folder's mails as rows: Wiedervorlage pinned in the inbox, the times in the folders Wiedervorlage and Geplant, what is still held marked in Sent. */
const useFolderRows = (
  accountId: string,
  mailbox: Mailbox,
  search: MailSearch,
  assigned: Assigned,
  me?: string | null,
) => {
  const filter = useMemo(
    () => ({
      mailboxId: mailbox.id,
      unreadOnly: search.unread,
      assignment: assigned && me ? { view: assigned, me } : undefined,
    }),
    [mailbox.id, search.unread, assigned, me],
  );
  // In "Geplant" each mail by itself: two of one conversation go out at their own times.
  const isScheduled = mailbox.role === "scheduled";
  const collapse = useThreadView() && !isScheduled;
  const list = useEmailList(accountId, filter, { collapse, sort: useMailSort() });
  const sendTimes = useSendTimes(isScheduled ? [accountId] : []);
  // In the inbox, what came back from Wiedervorlage and is not read yet: on top, by itself.
  const isInbox = mailbox.role === "inbox";
  const backFilter = useMemo(() => resurfacedFilter(mailbox.id, RESURFACED), [mailbox.id]);
  // Not in an assignment view: what came back belongs to anyone (or is done).
  const back = useEmailList(isInbox && !assigned ? accountId : "", backFilter);
  // On Wiedervorlage: when each comes back, the next first.
  const isSnoozed = mailbox.role === "snoozed";
  const snoozes = useSnoozes(isSnoozed ? accountId : "");
  // In Sent, what the server still holds: marked in the list ("Rückgängig"). In "Geplant" for
  // members, should Kontext not deliver the send times.
  const isSent = mailbox.role === "sent";
  const held = useHeldMails(isSent || isScheduled ? accountId : "");
  const rows = useMemo((): Row[] => {
    const sendAt = new Map(held.map((mail) => [lastingId(mail.emailId), mail.sendAt]));
    const listed: Row[] =
      list.data?.pages.flatMap((page) =>
        page.emails.map((email) => ({ email, sendAt: sendAt.get(lastingId(email.id)) })),
      ) ?? [];
    if (isScheduled) {
      const sendAtOf = (row: Row) => sendTimes.get(mailKey(accountId, row.email.id)) ?? row.sendAt;
      return bySendTime(listed.map((row) => ({ ...row, sendAt: sendAtOf(row) })));
    }
    if (isSnoozed)
      return bySnooze(
        listed.map((row) => ({
          ...row,
          snoozedUntil: snoozes.get(mailKey(accountId, row.email.id)),
        })),
      );
    const backRows: Row[] = isInbox
      ? (back.data?.pages.flatMap((page) => page.emails.map((email) => ({ email }))) ?? [])
      : [];
    return pinResurfaced(backRows, listed, {
      back: m.mail_resurfaced(),
      rest: m.mail_resurfaced_rest(),
    });
  }, [list.data, held, accountId, isScheduled, sendTimes, isSnoozed, snoozes, isInbox, back.data]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const onNearEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  return { rows, list, onNearEnd, isScheduled, isSnoozed, isSent };
};

type Assigned = MailSearch["assigned"];

/** A shared mailbox: "Alle / Ungelesen / Mir zugewiesen / Offen". */
const folderFilters = (shared: boolean, search: MailSearch, assigned: Assigned) => {
  if (shared)
    return (
      <FilterChips
        options={[
          {
            label: m.mail_filter_all(),
            on: !search.unread && !assigned,
            set: { unread: undefined, assigned: undefined },
          },
          {
            label: m.mail_filter_unread(),
            on: Boolean(search.unread) && !assigned,
            set: { unread: true, assigned: undefined },
          },
          {
            label: m.mail_filter_mine(),
            on: assigned === "mine",
            set: { unread: undefined, assigned: "mine" },
          },
          {
            label: m.mail_filter_open(),
            on: assigned === "open",
            set: { unread: undefined, assigned: "open" },
          },
        ]}
      />
    );
  return undefined;
};

/** What an empty list says, where it is not the usual "Keine E-Mails". */
const emptyText = (isScheduled: boolean, isSnoozed: boolean, assigned: Assigned) => {
  if (isScheduled) return m.mail_scheduled_empty();
  if (isSnoozed) return m.mail_snoozed_empty();
  if (assigned === "mine") return m.mail_mine_empty();
  if (assigned === "open") return m.mail_open_empty();
  return undefined;
};

/** Files dropped on the list: .eml imported into the folder, where it takes them. */
const useDropFiles = (accountId: string, mailbox: Mailbox) => {
  const importEml = useEmlImport();
  return acceptsImport(mailbox)
    ? (files: File[]) => void importEml({ accountId, mailboxId: mailbox.id }, files)
    : undefined;
};

export const MessageList = ({ accountId, mailbox, search }: Props) => {
  const accounts = useMailAccounts();
  const account = accounts.find((a) => a.id === accountId);
  const own = useOwnAddresses();
  const me = usePersonalAccountId();
  const shared = Boolean(account && !account.isPersonal);
  const assigned = shared && me ? search.assigned : undefined;
  const { rows, list, onNearEnd, isScheduled, isSnoozed, isSent } = useFolderRows(
    accountId,
    mailbox,
    search,
    assigned,
    me,
  );
  const { canRemove } = mailboxRights(mailbox);
  const dragMail = useCallback(
    (row: Row) =>
      canRemove && !isScheduled ? { accountId, from: mailbox.id, email: row.email } : undefined,
    [canRemove, isScheduled, accountId, mailbox.id],
  );
  const onDropFiles = useDropFiles(accountId, mailbox);
  const reading = readingOffline.use();
  return (
    <ListFrame
      title={mailboxName(mailbox)}
      subtitle={account && !account.isPersonal ? <SharedMailbox account={account} /> : undefined}
      accountLabel={account ? own.label(account) : ""}
      unread={mailbox.unreadEmails}
      rows={rows}
      isPending={list.isPending}
      isFetchingMore={list.isFetchingNextPage}
      onNearEnd={onNearEnd}
      search={search}
      showRecipient={isSent || isScheduled || mailbox.role === "drafts"}
      isDraft={mailbox.role === "drafts"}
      dragMail={dragMail}
      folderId={mailbox.id}
      inJunk={mailbox.role === "junk"}
      allMine={assigned === "mine"}
      titleAction={
        // Abgeholt wird ins eigene Postfach: in den Posteingang oder einen eigenen Ordner (#569).
        account?.isPersonal ? (
          <FetchNowButton folderId={mailbox.role === "inbox" ? undefined : mailbox.id} />
        ) : undefined
      }
      listAction={
        acceptsImport(mailbox) ? (
          <EmlImportButton accountId={accountId} mailbox={mailbox} />
        ) : undefined
      }
      onDropFiles={onDropFiles}
      sortable={!isScheduled && !isSnoozed}
      folderAction={
        <TrashActions accountId={accountId} mailbox={mailbox}>
          {canEmpty(mailbox) ? <EmptyFolder accountId={accountId} mailbox={mailbox} /> : null}
        </TrashActions>
      }
      // Ohne Ungelesene keine Wahl „Alle / Ungelesen“, wie in „Alle Gesendet“.
      filters={isSent || isScheduled ? [] : folderFilters(shared, search, assigned)}
      empty={
        reading && !list.data
          ? m.offline_list_missing()
          : emptyText(isScheduled, isSnoozed, assigned)
      }
    />
  );
};
