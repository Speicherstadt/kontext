/**
 * Wiedervorlage: the times kept on Kontext's server (/api/snoozes), the mails in the account's
 * snoozed folder. Putting away and taking back move the mails; the server brings them back when
 * they are due (server/snooze/waker.ts).
 */
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useClient } from "@/auth/auth";
import { listMailboxes, moveEmails } from "@/jmap/mail";
import { snoozedFolder } from "@/jmap/role-folder";
import { mailKey } from "@/lib/mail-id";
import { findRole } from "@/lib/mailboxes";
import { mailboxesKey, patchCachedEmails } from "@/mail-core/accounts";
import { useWaiting } from "@/mail-core/scheduled-mails";
import { refreshAfterMove } from "@/mail-core/sender-history";
import { RESURFACED, type Snooze } from "../../../server/snooze/snooze";

export { RESURFACED, type Snooze };

const send = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/snoozes${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};

/**
 * "Erinnern, wenn keine Antwort kommt" for a mail just sent: the server brings it to the inbox at
 * `until` unless an answer came (server/snooze/follow-up.ts).
 */
export const remindWithoutReply = (accountId: string, emailId: string, until: Date) =>
  send("PUT", "", { accountId, emailIds: [emailId], until: until.toISOString(), noReply: true });

/**
 * Under the account, so a change pushed for it (the mail moving) loads the times again. A time that
 * changes alone comes over the live connection (live/use-live.ts), also for the colleagues.
 */
const snoozesKey = (accountId: string) => [accountId, "snoozes"] as const;

const snoozesQuery = (accountId: string) => ({
  queryKey: snoozesKey(accountId),
  queryFn: async () =>
    (await send<{ snoozes: Snooze[] }>("GET", `?accountId=${encodeURIComponent(accountId)}`))
      .snoozes,
  enabled: Boolean(accountId),
});

/** When each mail of the account comes back, by `mailKey`. */
export const useSnoozes = (accountId: string): Map<string, string> => {
  const { data } = useQuery(snoozesQuery(accountId));
  return new Map((data ?? []).map((snooze) => [mailKey(accountId, snooze.emailId), snooze.until]));
};

/** When each mail of these accounts comes back, by `mailKey` („Alle Wiedervorlagen“). */
export const useSnoozesOf = (accountIds: string[]): Map<string, string> => {
  // `combine` gibt dieselben Daten zurück, solange sich keine Abfrage ändert: Die Liste sortiert
  // dann nicht bei jedem Zeichnen neu.
  const lists = useQueries({ queries: accountIds.map(snoozesQuery), combine: snoozeLists });
  const key = accountIds.join(",");
  return useMemo(
    () =>
      new Map(
        key
          .split(",")
          .flatMap((accountId, index) =>
            (lists[index] ?? []).map((snooze) => [
              mailKey(accountId, snooze.emailId),
              snooze.until,
            ]),
          ),
      ),
    [lists, key],
  );
};

const snoozeLists = (results: { data?: Snooze[] }[]) => results.map((result) => result.data);

export const useSnoozeActions = () => {
  const client = useClient();
  const { assertMovable } = useWaiting();
  const queryClient = useQueryClient();
  const settle = (accountId: string) => queryClient.invalidateQueries({ queryKey: [accountId] });

  const folders = (accountId: string) =>
    queryClient.fetchQuery({
      queryKey: mailboxesKey(accountId),
      queryFn: () => listMailboxes(client, accountId),
    });

  /** Der Ordner „Wiedervorlage“; ein neuer steht danach auch in der Seitenleiste. */
  const snoozedId = async (accountId: string): Promise<string> => {
    const mailboxes = await folders(accountId);
    const id = await snoozedFolder(client, accountId, mailboxes);
    if (!mailboxes.some((mailbox) => mailbox.id === id))
      await queryClient.invalidateQueries({ queryKey: mailboxesKey(accountId) });
    return id;
  };

  /** Brings mails back into the inbox now (and forgets their time). */
  const bringBack = async (accountId: string, ids: string[]) => {
    const [snoozed, inbox] = await folders(accountId).then((list) => [
      findRole(list, "snoozed"),
      findRole(list, "inbox"),
    ]);
    if (!snoozed || !inbox) throw new Error("Kein Posteingang");
    try {
      await moveEmails(client, accountId, ids, snoozed.id, inbox.id);
      await send("POST", "/remove", { accountId, emailIds: ids });
    } finally {
      await settle(accountId);
    }
  };

  return {
    /**
     * Puts mails away until `until`: first the time on the server, then the move – a time
     * without the mail in the folder is simply dropped when due. Returns the way back.
     */
    snooze: async (accountId: string, ids: string[], from: string, until: Date) => {
      await assertMovable(accountId, ids);
      const to = await snoozedId(accountId);
      await send("PUT", "", { accountId, emailIds: ids, until: until.toISOString() });
      // Already on Wiedervorlage: only the time changes.
      if (from === to) {
        await settle(accountId);
        return async () => undefined;
      }
      patchCachedEmails(queryClient, accountId, ids, () => null);
      try {
        // Back again before: put away anew, it is no longer "wieder vorgelegt".
        await moveEmails(client, accountId, ids, from, to, { [RESURFACED]: null });
      } finally {
        refreshAfterMove(queryClient, accountId, [from]);
        await settle(accountId);
      }
      return async () => {
        try {
          await moveEmails(client, accountId, ids, to, from);
          await send("POST", "/remove", { accountId, emailIds: ids });
        } finally {
          refreshAfterMove(queryClient, accountId, [from]);
          await settle(accountId);
        }
      };
    },
    bringBack,
  };
};
