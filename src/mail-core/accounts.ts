/**
 * The mail building blocks other features use too: the mail accounts and their folders, and the
 * cache helpers for mail lists. Query keys start with the JMAP account id, so a push for that
 * account refreshes exactly its data.
 */
import {
  type InfiniteData,
  useQueries,
  useQuery,
  type useQueryClient,
} from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useIsAccountGone, useSession } from "@/auth/session";
import { usePrincipals } from "@/directory/queries";
import { CAPABILITIES, isJmapError } from "@/jmap/client";
import { type EmailPage, listIdentities, listMailboxes } from "@/jmap/mail";
import type { Account, EmailSummary, Mailbox } from "@/jmap/types";
import { type AccountFolder, foldersWithRole } from "@/lib/inboxes";
import { type MailAccount, sortMailAccounts } from "@/lib/mail-accounts";
import { mailboxOrderOf } from "@/lib/mailbox-order";
import { gaveNoAnswer } from "@/lib/query-answer";

/** `mayCreateTopLevelMailbox` aus den Mail-Fähigkeiten des Kontos; undefined, wo es fehlt. */
const mayCreateTopLevel = (capabilities: Record<string, unknown>): boolean | undefined => {
  const mail = capabilities[CAPABILITIES.mail];
  const value =
    typeof mail === "object" && mail !== null
      ? Reflect.get(mail, "mayCreateTopLevelMailbox")
      : undefined;
  return typeof value === "boolean" ? value : undefined;
};

export const mailboxesKey = (accountId: string) => [accountId, "mailboxes"] as const;

/**
 * Mail accounts the user can open: the own one first, then shared mailboxes like info@, then
 * mailboxes of former colleagues handed over by the Firmenverwaltung, unless the user put them in
 * an order of their own (lib/mailbox-order.ts). A colleague who shares only
 * an address book or calendar also shows up as an account in the session; such an account counts
 * only if it is a group or shows folders. `ready` once the session is there and every such account
 * has answered with its folders: until then, an account missing from the list may still come.
 */
export const useMailAccountState = (): { accounts: MailAccount[]; ready: boolean } => {
  const client = useClient();
  const { data: session } = useSession();
  const { data: principals = [] } = usePrincipals();
  const groups = new Set(principals.filter((p) => p.type === "group").map((p) => p.id));
  const candidates = Object.entries(session?.accounts ?? {})
    .filter(([, account]) => CAPABILITIES.mail in account.accountCapabilities)
    .map(([id, account]) => ({ id, ...account }));
  const ownId = candidates.find((a) => a.isPersonal)?.id ?? "";
  const { data: own = [] } = useQuery({
    queryKey: mailboxesKey(ownId),
    queryFn: () => listMailboxes(client, ownId),
    enabled: ownId !== "",
  });
  const others = candidates.filter((a) => !a.isPersonal && !groups.has(a.id));
  const folders = useQueries({
    queries: others.map((account) => ({
      queryKey: mailboxesKey(account.id),
      queryFn: () => listMailboxes(client, account.id),
      retry: false,
    })),
  });
  const handedOver = new Set(
    others.filter((_, index) => (folders[index]?.data?.length ?? 0) > 0).map((a) => a.id),
  );
  const kind = (a: Account): MailAccount["kind"] =>
    a.isPersonal ? "own" : groups.has(a.id) ? "shared" : "handedOver";
  const accounts = sortMailAccounts(
    candidates
      .filter((a) => a.isPersonal || groups.has(a.id) || handedOver.has(a.id))
      .map((a) => ({
        ...a,
        kind: kind(a),
        mayCreateTopLevel: mayCreateTopLevel(a.accountCapabilities),
      })),
    mailboxOrderOf(own),
  );
  return { accounts, ready: Boolean(session) && folders.every((result) => !result.isPending) };
};

export const useMailAccounts = (): MailAccount[] => useMailAccountState().accounts;

const useMailboxLists = () => {
  const client = useClient();
  const accounts = useMailAccounts();
  const results = useQueries({
    queries: accounts.map((account) => ({
      queryKey: mailboxesKey(account.id),
      queryFn: () => listMailboxes(client, account.id),
    })),
  });
  return { accounts, results };
};

/** The folders of every mail account, by account id (same cache as each folder list). */
export const useAllMailboxes = (): Record<string, Mailbox[] | undefined> => {
  const { accounts, results } = useMailboxLists();
  return Object.fromEntries(accounts.map((account, index) => [account.id, results[index]?.data]));
};

/** Ob die Ordner eines Kontos fehlen, weil der Server nicht antwortet. */
export const useMailboxesUnanswered = (): boolean => useMailboxLists().results.some(gaveNoAnswer);

/** The inbox of every mail account (own first), for the badges and notifications. */
export const useInboxes = (): AccountFolder[] =>
  foldersWithRole(useMailAccounts(), useAllMailboxes(), "inbox");

export const useMailboxes = (accountId: string) => {
  const client = useClient();
  return useQuery({
    queryKey: mailboxesKey(accountId),
    queryFn: () => listMailboxes(client, accountId),
  });
};

/**
 * Whether the mailbox is gone while someone looks at it: nobody shares the account any more, or it
 * still shares a calendar, say, but no folder.
 */
export const useIsMailboxGone = (accountId: string | undefined): boolean => {
  const client = useClient();
  const accountGone = useIsAccountGone(accountId);
  const { data: folders } = useQuery({
    queryKey: mailboxesKey(accountId ?? ""),
    queryFn: () => listMailboxes(client, accountId!),
    enabled: Boolean(accountId) && !accountGone,
  });
  return accountGone || (Boolean(accountId) && folders?.length === 0);
};

/**
 * The addresses one may send from in an account. Only owners (the user, members of a shared
 * mailbox) may read them; someone a mailbox was merely shared with gets "forbidden" at once.
 */
export const identitiesQuery = (client: ReturnType<typeof useClient>, accountId: string) => ({
  queryKey: [accountId, "identities"],
  queryFn: () => listIdentities(client, accountId),
  retry: (count: number, error: Error) =>
    !(isJmapError(error) && error.type === "forbidden") && count < 3,
});

export const useIdentities = (accountId: string) => {
  const client = useClient();
  return useQuery(identitiesQuery(client, accountId));
};

type ListData = InfiniteData<EmailPage, number>;

/** Applies a change to the emails in every cached list of the account, for instant feedback. */
/**
 * A paged mail list. Other queries share the `[accountId, "emails"]` prefix with a plain array
 * (the last mails with a person, sender-panel.tsx and the contact view); they are left alone.
 */
const isListData = (data: unknown): data is ListData =>
  typeof data === "object" && data !== null && "pages" in data;

/** Applies a change to the given mails of one cached list; null drops a mail. */
export const patchListData = <T>(
  data: T,
  ids: string[],
  patch: (email: EmailSummary) => EmailSummary | null,
): T => {
  if (!isListData(data)) return data;
  const wanted = new Set(ids);
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      emails: page.emails.flatMap((email) => {
        if (!wanted.has(email.id)) return [email];
        const next = patch(email);
        return next ? [next] : [];
      }),
    })),
  };
};

export const patchCachedEmails = (
  queryClient: ReturnType<typeof useQueryClient>,
  accountId: string,
  ids: string[],
  patch: (email: EmailSummary) => EmailSummary | null,
) =>
  queryClient.setQueriesData<unknown>({ queryKey: [accountId, "emails"] }, (data: unknown) =>
    patchListData(data, ids, patch),
  );

/** Keeps the unread counters of the folders right while a read/unread change is on its way. */
export const adjustUnreadCounts = (
  queryClient: ReturnType<typeof useQueryClient>,
  accountId: string,
  ids: string[],
  seen: boolean,
) => {
  const wanted = new Set(ids);
  const changed = new Map<string, EmailSummary>();
  for (const [, data] of queryClient.getQueriesData<unknown>({
    queryKey: [accountId, "emails"],
  })) {
    const emails = isListData(data) ? data.pages.flatMap((page) => page.emails) : [];
    for (const email of emails) {
      if (wanted.has(email.id) && Boolean(email.keywords.$seen) !== seen)
        changed.set(email.id, email);
    }
  }
  if (changed.size === 0) return;
  queryClient.setQueryData<Mailbox[]>(mailboxesKey(accountId), (mailboxes) =>
    mailboxes?.map((mailbox) => {
      const count = [...changed.values()].filter((email) => email.mailboxIds[mailbox.id]).length;
      return count
        ? { ...mailbox, unreadEmails: Math.max(0, mailbox.unreadEmails + (seen ? -count : count)) }
        : mailbox;
    }),
  );
};
