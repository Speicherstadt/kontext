/**
 * Ein Sammelordner wie „Alle Posteingänge“ (`/mail/all/inbox`) oder „Alle Gesendet“
 * (`/mail/all/sent`, combined-folders.ts): die gemeinsame Liste, und die offene Mail gelesen und
 * beantwortet im Postfach, zu dem sie gehört (`account` in der Adresse), damit eine Antwort aus
 * info@ als info@ rausgeht.
 */
import type { MailSearch } from "@/features/mail/search-params";
import type { CombinedFolder } from "./combined-folders";
import { CombinedList } from "./combined-list";
import { Composer } from "./lazy-composer";
import { MailLayout } from "./mail-layout";
import { MailSidebar } from "./mail-sidebar";
import { MessageView } from "./message-view";
import { useFoldersWithRole, useMailAccounts } from "./queries";

export const CombinedPage = ({
  folder,
  search,
}: {
  folder: CombinedFolder;
  search: MailSearch;
}) => {
  const accounts = useMailAccounts();
  const own = accounts.find((account) => account.isPersonal);
  const boxes = useFoldersWithRole(folder.role);
  const readerAccount = search.account ?? own?.id;
  const reader = boxes.find(({ account }) => account.id === readerAccount);
  const composeAccount = search.compose === "new" ? own?.id : readerAccount;

  return (
    <MailLayout
      search={search}
      sidebar={
        own ? <MailSidebar accountId={own.id} mailbox={undefined} view={folder.role} /> : null
      }
      list={
        boxes.length ? (
          <CombinedList key={folder.role} folder={folder} boxes={boxes} search={search} />
        ) : null
      }
      main={
        search.compose && composeAccount ? (
          <Composer
            key={`${search.compose}-${search.email ?? search.emails ?? ""}`}
            accountId={composeAccount}
            mode={search.compose}
            sourceEmailId={search.compose === "new" ? undefined : search.email}
            forwardIds={search.emails?.split(",")}
            prefill={{ to: search.to }}
          />
        ) : reader ? (
          <MessageView
            accountId={reader.account.id}
            mailbox={reader.mailbox}
            emailId={search.email}
          />
        ) : null
      }
    />
  );
};
