/**
 * Ein Sammelordner wie „Alle Posteingänge“ (`/mail/all/inbox`) oder „Alle Markierten“
 * (`/mail/all/flagged`, combined-folders.ts): die gemeinsame Liste, und die offene Mail gelesen
 * und beantwortet im Postfach, zu dem sie gehört (`account` in der Adresse), damit eine Antwort
 * aus info@ als info@ rausgeht. Mit `accountId` dieselbe Liste für ein Postfach („Markiert“).
 */
import { useMemo } from "react";
import { usePersonalAccountId } from "@/account/queries";
import { composeSource, type MailSearch } from "@/features/mail/search-params";
import { lookup } from "@/lib/lookup";
import { type CombinedFolder, combinedSources } from "./combined-folders";
import { CombinedList } from "./combined-list";
import { Composer } from "./lazy-composer";
import { MailLayout } from "./mail-layout";
import { MailReader } from "./mail-reader";
import { MailSidebar } from "./mail-sidebar";
import { useAllMailboxes, useMailAccounts } from "./queries";

export const CombinedPage = ({
  folder,
  accountId,
  search,
}: {
  folder: CombinedFolder;
  /** Nur dieses Postfach; ohne Angabe alle. */
  accountId?: string;
  search: MailSearch;
}) => {
  const all = useMailAccounts();
  const accounts = useMemo(
    () => (accountId ? all.filter((account) => account.id === accountId) : all),
    [all, accountId],
  );
  // Das Postfach für eine neue Mail und die Seitenleiste.
  const home = accountId ? accounts[0] : all.find((account) => account.isPersonal);
  const mailboxes = useAllMailboxes();
  const me = usePersonalAccountId();
  const sources = useMemo(
    () => combinedSources(folder, accounts, mailboxes, me),
    [folder, accounts, mailboxes, me],
  );
  const readerAccount = search.account ?? home?.id;
  const composeAccount = search.compose === "new" ? home?.id : readerAccount;

  return (
    <MailLayout
      search={search}
      sidebar={
        home ? (
          <MailSidebar
            accountId={home.id}
            mailbox={undefined}
            {...(accountId ? { flagged: true } : { view: folder.id })}
          />
        ) : null
      }
      list={
        sources.length ? (
          <CombinedList
            key={`${folder.id}-${accountId ?? ""}`}
            single={Boolean(accountId)}
            folder={folder}
            sources={sources}
            mailboxes={mailboxes}
            search={search}
          />
        ) : null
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
