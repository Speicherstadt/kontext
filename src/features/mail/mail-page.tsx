/**
 * The mail app: folders | list | reading pane or composer. On a phone one of them fills the
 * screen at a time, chosen by the URL (folders, email, compose), so the back button works.
 */
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { ListPlaceholder } from "@/components/ui/placeholder";
import { composeSource, type MailSearch } from "@/features/mail/search-params";
import type { Mailbox } from "@/jmap/types";
import { shareStart } from "@/lib/mailto";
import { takeShared } from "@/pwa/share-cache";
import { combinedFolder, FLAGGED } from "./combined-folders";
import { CombinedPage } from "./combined-page";
import { Composer } from "./lazy-composer";
import { MailLayout } from "./mail-layout";
import { MailSidebar } from "./mail-sidebar";
import { MessageList } from "./message-list";
import { MessageView } from "./message-view";
import { useMailboxes } from "./queries";
import { SearchPage } from "./search-page";
import { SharedOffer } from "./shared-offer";
import { useLeaveGoneMailbox } from "./use-leave-gone-account";

/** The URL's account for the lists over all mailboxes: search and the combined folders. */
export const ALL_ACCOUNTS = "all";

/** The URL names a mailbox by id or, for the standard folders, by role ("inbox"). */
export const resolveMailbox = (
  mailboxes: Mailbox[] | undefined,
  param: string,
): Mailbox | undefined =>
  mailboxes?.find((mailbox) => mailbox.id === param) ??
  mailboxes?.find((mailbox) => mailbox.role === param);

type Props = { accountId: string; mailboxParam: string; search: MailSearch };

export const MailPage = (props: Props) =>
  props.accountId !== ALL_ACCOUNTS && props.mailboxParam === FLAGGED.id ? (
    <CombinedPage folder={FLAGGED} accountId={props.accountId} search={props.search} />
  ) : props.accountId !== ALL_ACCOUNTS ? (
    <FolderPage {...props} />
  ) : props.mailboxParam === "search" ? (
    <SearchPage search={props.search} />
  ) : (
    <CombinedPage folder={combinedFolder(props.mailboxParam)} search={props.search} />
  );

/**
 * What another app shared, read once from the service worker's cache (taking it removes it, so
 * the query keeps it for the composer).
 */
const useShared = (id: string | undefined) => {
  const { data, isPending } = useQuery({
    queryKey: ["shared", id],
    queryFn: async () => {
      const item = await takeShared(id!);
      return item ? { ...shareStart(item), files: item.files } : null;
    },
    enabled: Boolean(id),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });
  return { shared: data ?? undefined, waiting: Boolean(id) && isPending };
};

const FolderPage = ({ accountId, mailboxParam, search }: Props) => {
  const mailboxes = useMailboxes(accountId);
  const { shared, waiting } = useShared(search.shared);
  // Shared content goes into the mail only once the person takes it (shared-offer.tsx).
  const [taken, setTaken] = useState<string>();
  const offered = Boolean(search.shared && shared) && taken !== search.shared;
  const mailbox = resolveMailbox(mailboxes.data, mailboxParam);
  const gone = useLeaveGoneMailbox(accountId, search);
  const navigate = useNavigate();

  // A folder that is gone (deleted elsewhere) falls back to the inbox.
  useEffect(() => {
    if (mailboxes.data && !mailbox && !gone && mailboxParam !== "inbox") {
      void navigate({
        to: "/mail/$accountId/$mailboxId",
        params: { accountId, mailboxId: "inbox" },
        replace: true,
      });
    }
  }, [mailboxes.data, mailbox, gone, mailboxParam, accountId, navigate]);

  return (
    <MailLayout
      search={search}
      sidebar={<MailSidebar accountId={accountId} mailbox={mailbox} open={search.folders} />}
      list={
        mailbox ? (
          <MessageList accountId={accountId} mailbox={mailbox} search={search} />
        ) : mailboxes.isPending ? (
          <ListPlaceholder footer={<TabBar />} />
        ) : null
      }
      main={
        mailbox && search.compose && shared && offered ? (
          <SharedOffer
            shared={shared}
            onTake={() => setTaken(search.shared)}
            onDiscard={() =>
              void navigate({
                to: "/mail/$accountId/$mailboxId",
                params: { accountId, mailboxId: mailboxParam },
              })
            }
          />
        ) : (mailbox || gone) && search.compose && !waiting ? (
          <Composer
            key={`${search.compose}-${composeSource(search) ?? search.emails ?? ""}-${search.shared ?? ""}`}
            accountId={accountId}
            mode={search.compose}
            sourceEmailId={composeSource(search)}
            forwardIds={search.emails?.split(",")}
            prefill={{
              to: search.to,
              cc: search.cc,
              subject: search.subject ?? shared?.subject,
              body: search.body ?? shared?.body,
              files: shared?.files,
            }}
          />
        ) : mailbox ? (
          <MessageView accountId={accountId} mailbox={mailbox} emailId={search.email} />
        ) : null
      }
    />
  );
};
