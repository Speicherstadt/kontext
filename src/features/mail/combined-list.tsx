/**
 * Die Liste eines Sammelordners (combined-folders.ts): der Ordner dieser Rolle aus dem eigenen und
 * den anderen Postfächern in einer Liste, in der gewählten Reihenfolge.
 */
import { useCallback, useMemo } from "react";
import type { MailSearch } from "@/features/mail/search-params";
import { type AccountFolder, resurfacedFilter } from "@/lib/inboxes";
import { mailboxRights } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { RESURFACED } from "../snooze/queries";
import type { CombinedFolder } from "./combined-folders";
import type { Row } from "./list-frame";
import { MergedList } from "./merged-list";

type Props = { folder: CombinedFolder; boxes: AccountFolder[]; search: MailSearch };

export const CombinedList = ({ folder, boxes, search }: Props) => {
  const unreadOnly = folder.countsUnread ? search.unread : undefined;
  const sources = useMemo(
    () =>
      boxes.map(({ account, mailbox }) => ({
        account,
        filter: { mailboxId: mailbox.id, unreadOnly },
      })),
    [boxes, unreadOnly],
  );
  // Was in einem der Posteingänge aus der Wiedervorlage zurück ist: oben, wie in einem Posteingang.
  const pinned = useMemo(
    () =>
      folder.pinsResurfaced
        ? {
            sources: boxes.map(({ account, mailbox }) => ({
              account,
              filter: resurfacedFilter(mailbox.id, RESURFACED),
            })),
            headings: { back: m.mail_resurfaced(), rest: m.mail_resurfaced_rest() },
          }
        : undefined,
    [boxes, folder.pinsResurfaced],
  );
  /** Eine Mail wird aus dem Ordner ihres Postfachs gezogen, wenn er das Verschieben erlaubt. */
  const dragMail = useCallback(
    (row: Row) => {
      const box = boxes.find(({ account }) => account.id === row.account?.id)?.mailbox;
      return box && mailboxRights(box).canRemove
        ? { accountId: row.account!.id, from: box.id, email: row.email }
        : undefined;
    },
    [boxes],
  );
  return (
    <MergedList
      sources={sources}
      search={search}
      title={folder.title()}
      unread={
        folder.countsUnread ? boxes.reduce((sum, { mailbox }) => sum + mailbox.unreadEmails, 0) : 0
      }
      // Ohne Ungelesene keine Wahl „Alle / Ungelesen“, wie im einzelnen Gesendet.
      filters={folder.countsUnread ? undefined : []}
      showRecipient={folder.showsRecipient}
      dragMail={dragMail}
      pinned={pinned}
    />
  );
};
