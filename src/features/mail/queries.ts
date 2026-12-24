/**
 * Data hooks of the mail app. Query keys start with the JMAP account id, so a push for that
 * account refreshes exactly its data. Accounts, folders and the list cache helpers are in
 * mail-core/accounts.ts, which other features use too.
 */
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { useClient } from "@/auth/auth";
import type { JmapClient } from "@/jmap/client";
import { updateMailboxes } from "@/jmap/folders";
import {
  createMailbox,
  type EmailFilter,
  type EmailPage,
  getEmail,
  getQuota,
  queryEmails,
} from "@/jmap/mail";
import { isNotMember } from "@/jmap/scheduled";
import { type HeldMail, heldMails } from "@/jmap/submissions";
import type { Mailbox } from "@/jmap/types";
import type { FolderPatch } from "@/lib/folder-drop";
import { mailKey } from "@/lib/mail-id";
import { DEFAULT_SORT, type MailSort, sortComparators } from "@/lib/mail-sort";
import { ownFoldersIn } from "@/lib/mailboxes";
import { joiningSortOrder } from "@/lib/reorder";
import { mailboxesKey } from "@/mail-core/accounts";
import { useCategories } from "../categories/queries";

export {
  adjustUnreadCounts,
  mailboxesKey,
  patchCachedEmails,
  patchListData,
  useAllMailboxes,
  useIdentities,
  useInboxes,
  useMailAccounts,
  useMailboxes,
} from "@/mail-core/accounts";

/**
 * A folder's mails in the chosen order (newest first by default); with `collapse`, one line per
 * conversation. Sorting by category needs the account's categories, in its order.
 */
export const useEmailList = (
  accountId: string,
  filter: EmailFilter,
  { collapse = false, sort = DEFAULT_SORT }: { collapse?: boolean; sort?: MailSort } = {},
) => {
  const client = useClient();
  const categories = useCategories(sort === "category" ? accountId : undefined).map(
    (category) => category.keyword,
  );
  const comparators = sortComparators(sort, { threads: collapse, categories });
  return useInfiniteQuery({
    queryKey: [accountId, "emails", filter, collapse, comparators],
    queryFn: ({ pageParam }) =>
      queryEmails(client, accountId, filter, pageParam, 50, {
        collapseThreads: collapse,
        sort: comparators,
      }),
    // No account: nothing to list (e.g. "wieder vorgelegt" outside the inbox).
    enabled: Boolean(accountId),
    initialPageParam: 0,
    getNextPageParam: (last: EmailPage) => {
      const next = last.position + last.emails.length;
      return next < last.total && last.emails.length > 0 ? next : undefined;
    },
  });
};

export const useEmail = (accountId: string, id: string | undefined) => {
  const client = useClient();
  return useQuery({
    queryKey: [accountId, "email", id],
    queryFn: () => getEmail(client, accountId, id!),
    enabled: Boolean(id),
  });
};

export const useQuota = (accountId: string) => {
  const client = useClient();
  return useQuery({ queryKey: [accountId, "quota"], queryFn: () => getQuota(client, accountId) });
};

export const useCreateMailbox = (accountId: string) => {
  const client = useClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, parentId }: { name: string; parentId: string | null }) => {
      const mailboxes = queryClient.getQueryData<Mailbox[]>(mailboxesKey(accountId)) ?? [];
      const sortOrder = joiningSortOrder(ownFoldersIn(parentId, mailboxes));
      return createMailbox(client, accountId, name, parentId, { sortOrder });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: mailboxesKey(accountId) }),
  });
};

/** Ordner umsortieren und verschieben, mehrere auf einmal; sofort zu sehen. */
export const useUpdateFolders = (accountId: string) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const queryKey = mailboxesKey(accountId);
  const mutationKey = [accountId, "update-folders"];
  return useMutation({
    mutationKey,
    mutationFn: (patches: Record<string, FolderPatch>) =>
      updateMailboxes(client, accountId, patches),
    // Nacheinander: Zwei schnelle Schritte sollen in ihrer Reihenfolge ankommen.
    scope: { id: `folder-order:${accountId}` },
    onMutate: (patches) => {
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Mailbox[]>(queryKey, (mailboxes) =>
        mailboxes?.map((box) => ({ ...box, ...patches[box.id] })),
      );
    },
    // Erst nach dem letzten wartenden Schritt: Der Stand dazwischen ließe die Liste zurückspringen.
    onSettled: () =>
      queryClient.isMutating({ mutationKey }) === 1
        ? queryClient.invalidateQueries({ queryKey })
        : undefined,
  });
};

/** One account's held mails: key and pace in one place for `useHeldMails` and `useHeldMailsOf`. */
const heldQuery = (client: JmapClient, accountId: string) => ({
  queryKey: [accountId, "held"],
  queryFn: () => heldMails(client, accountId),
  enabled: Boolean(accountId),
  // While the server holds any: a mail past its time goes out, or is retried after a refusal.
  refetchInterval: (query: { state: { data: HeldMail[] | undefined } }) =>
    query.state.data?.length ? 30_000 : false,
});

/** Mails the server still holds in this account: scheduled ones, and those within "Rückgängig". */
export const useHeldMails = (accountId: string) => {
  const client = useClient();
  return useQuery(heldQuery(client, accountId)).data ?? [];
};

/** Ob Stalwart den Versand dieses Postfachs nicht zeigt: Nur Mitglieder sehen und stoppen ihn. */
export const useHeldRefused = (accountId: string): boolean => {
  const client = useClient();
  return isNotMember(useQuery(heldQuery(client, accountId)).error);
};

const sendTimes = (results: { data?: HeldMail[] }[]) =>
  results.map((result) => result.data?.map(({ emailId, sendAt }) => [emailId, sendAt] as const));

/**
 * When each held mail of these accounts goes out, by account and mail (`mailKey`), for "Alle
 * Gesendet". An account whose submissions one may not see (shared, not a member: Stalwart answers
 * EmailSubmission/query and /get only to members: `assert_is_member`, crates/jmap/src/api/request.rs
 * in Stalwart 1.3.1) just stays without marks, as in its own Sent folder.
 */
export const useHeldMailsOf = (accountIds: string[]): Map<string, string> => {
  const client = useClient();
  // `combine` returns the same data while no query changes: the list does not sort on every render.
  const lists = useQueries({
    queries: accountIds.map((accountId) => heldQuery(client, accountId)),
    combine: sendTimes,
  });
  const key = accountIds.join(",");
  return useMemo(
    () =>
      new Map(
        key
          .split(",")
          .flatMap((accountId, index) =>
            (lists[index] ?? []).map(([emailId, sendAt]) => [mailKey(accountId, emailId), sendAt]),
          ),
      ),
    [lists, key],
  );
};
