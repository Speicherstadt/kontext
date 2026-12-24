/**
 * Die Liste eines Sammelordners (combined-folders.ts): was jedes Postfach beiträgt, in einer Liste,
 * in der gewählten Reihenfolge; bei „Alle Wiedervorlagen“ und „Alle Geplanten“ danach, wann jede Mail dran ist.
 */
import { useCallback, useMemo } from "react";
import type { MailSearch } from "@/features/mail/search-params";
import type { Mailbox } from "@/jmap/types";
import { bySendTime, bySnooze, resurfacedFilter } from "@/lib/inboxes";
import { mailKey } from "@/lib/mail-id";
import { mailboxName, mailboxRights } from "@/lib/mailboxes";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { useSendTimes } from "../scheduled/queries";
import { RESURFACED, useSnoozesOf } from "../snooze/queries";
import { type CombinedFolder, type CombinedSource, folderCount } from "./combined-folders";
import { FetchNowButton } from "./fetch-now-button";
import { type Row, SharedMailbox } from "./list-frame";
import { MergedList } from "./merged-list";
import { useHeldMailsOf } from "./queries";

type Props = {
  folder: CombinedFolder;
  sources: CombinedSource[];
  /** Die Ordner jedes Postfachs, um den Ordner einer Mail zu finden. */
  mailboxes: Record<string, Mailbox[] | undefined>;
  search: MailSearch;
  /** Nur ein Postfach: Es steht neben dem Titel statt in jeder Zeile. */
  single?: boolean;
};

/** Was aus der Wiedervorlage in einem der Posteingänge zurück ist: oben, wie in einem Posteingang. */
const resurfaced = (sources: CombinedSource[]) => ({
  sources: sources.flatMap(({ account, box }) =>
    box ? [{ account, filter: resurfacedFilter(box.id, RESURFACED) }] : [],
  ),
  headings: { back: m.mail_resurfaced(), rest: m.mail_resurfaced_rest() },
});

export const CombinedList = ({ folder, sources, mailboxes, search, single = false }: Props) => {
  const unreadOnly = folder.unreadFilter ? search.unread : undefined;
  const feeds = useMemo(
    () =>
      sources.map(({ account, filter }) => ({
        account,
        filter: unreadOnly && "mailboxId" in filter ? { ...filter, unreadOnly } : filter,
      })),
    [sources, unreadOnly],
  );
  const pinned = useMemo(
    () => (folder.pinsResurfaced ? resurfaced(sources) : undefined),
    [sources, folder.pinsResurfaced],
  );
  const snoozes = useSnoozesOf(folder.bySnooze ? sources.map(({ account }) => account.id) : []);
  const held = useHeldMailsOf(folder.showsHeld ? sources.map(({ account }) => account.id) : []);
  const sendTimes = useSendTimes(folder.bySendTime ? sources.map(({ account }) => account.id) : []);
  /** Der Ordner, in dem die Mail einer Zeile liegt. */
  const folderOf = useCallback(
    (row: Row) =>
      (mailboxes[row.account?.id ?? ""] ?? []).find((box) => row.email.mailboxIds[box.id]),
    [mailboxes],
  );
  const decorate = useCallback(
    (row: Row): Row => {
      const box = folder.showsFolder ? folderOf(row) : undefined;
      const key = `${row.account?.id}/${row.email.id}`;
      const waiting = mailKey(row.account?.id ?? "", row.email.id);
      const sendAt = held.get(waiting) ?? sendTimes.get(waiting);
      return {
        ...row,
        ...(single && row.account ? { account: { ...row.account, label: "" } } : {}),
        ...(box ? { folder: mailboxName(box) } : {}),
        ...(folder.bySnooze ? { snoozedUntil: snoozes.get(key) } : {}),
        ...(sendAt ? { sendAt } : {}),
      };
    },
    [folder.showsFolder, folder.bySnooze, folderOf, snoozes, held, sendTimes, single],
  );
  /** Eine Mail wird aus ihrem Ordner gezogen, wenn er das Verschieben erlaubt; nie aus „Geplant“. */
  const dragMail = useCallback(
    (row: Row) => {
      const box = folderOf(row);
      return box && box.role !== "scheduled" && mailboxRights(box).canRemove
        ? { accountId: row.account!.id, from: box.id, email: row.email }
        : undefined;
    },
    [folderOf],
  );
  const arrange = folder.bySnooze ? bySnooze : folder.bySendTime ? bySendTime : undefined;
  const own = useOwnAddresses();
  const only = single ? sources[0]?.account : undefined;
  return (
    <MergedList
      sources={feeds}
      search={search}
      title={folder.title()}
      subtitle={only && !only.isPersonal ? () => <SharedMailbox account={only} /> : undefined}
      accountLabel={only ? own.label(only) : undefined}
      titleAction={folder.id === "inbox" ? <FetchNowButton /> : undefined}
      unread={folder.unreadFilter ? folderCount(folder, sources) : 0}
      // Ohne Ungelesene keine Wahl „Alle / Ungelesen“, wie im einzelnen Gesendet.
      filters={folder.unreadFilter ? undefined : []}
      showRecipient={folder.showsRecipient}
      empty={folder.empty?.()}
      decorate={decorate}
      arrange={arrange}
      sortable={!arrange}
      single={folder.bySendTime}
      dragMail={dragMail}
      pinned={pinned}
    />
  );
};
