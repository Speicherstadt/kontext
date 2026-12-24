/**
 * „Später senden“: Die Mail wartet im Ordner „Geplant“, ihre Sendezeit steht auf dem Server von
 * Kontext (/api/scheduled), für alle, die das Postfach öffnen können. Nach dem Versand bringt der
 * Server sie nach „Gesendet“ (server/scheduled/mover.ts).
 */
import { type QueryClient, useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import type { JmapClient } from "@/jmap/client";
import { listMailboxes, moveEmails } from "@/jmap/mail";
import { scheduledFolder } from "@/jmap/scheduled";
import { mailKey } from "@/lib/mail-id";
import { findRole } from "@/lib/mailboxes";
import { mailboxesKey } from "@/mail-core/accounts";
import type { ScheduledMail } from "../../../server/scheduled/scheduled";

const send = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(`/api/scheduled${path}`, { credentials: "same-origin", ...init });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};

/** Unter dem Konto: Ein Push für das Konto (die Mail wandert) lädt auch die Zeiten neu. */
const scheduledQuery = (accountId: string) => ({
  queryKey: [accountId, "scheduled"],
  queryFn: async () =>
    (await send<{ scheduled: ScheduledMail[] }>(`?accountId=${encodeURIComponent(accountId)}`))
      .scheduled,
  enabled: Boolean(accountId),
});

const scheduledLists = (results: { data?: ScheduledMail[] }[]) => results.map(({ data }) => data);

/** Wann jede geplante Mail dieser Konten rausgeht, nach Konto und Mail (`mailKey`). */
export const useSendTimes = (accountIds: string[]): Map<string, string> => {
  // `combine` gibt dieselben Daten zurück, solange sich keine Abfrage ändert: Die Liste sortiert
  // dann nicht bei jedem Zeichnen neu.
  const lists = useQueries({ queries: accountIds.map(scheduledQuery), combine: scheduledLists });
  return useMemo(
    () =>
      new Map(
        lists.flatMap((list) =>
          (list ?? []).map((mail) => [mailKey(mail.accountId, mail.emailId), mail.sendAt] as const),
        ),
      ),
    [lists],
  );
};

/**
 * Legt eine geplante Mail von „Gesendet“ nach „Geplant“: erst die Zeit auf den Server, dann die Mail.
 * Eine Zeit ohne Mail im Ordner verfällt, eine Mail ohne Zeit bliebe für immer dort.
 */
export const fileScheduled = async (
  client: JmapClient,
  queryClient: QueryClient,
  mail: ScheduledMail,
): Promise<void> => {
  const { accountId, emailId } = mail;
  const queryKey = mailboxesKey(accountId);
  const mailboxes = await queryClient.fetchQuery({
    queryKey,
    queryFn: () => listMailboxes(client, accountId),
  });
  const sent = findRole(mailboxes, "sent");
  if (!sent) throw new Error("Kein Sent");
  const to = await scheduledFolder(client, accountId, mailboxes);
  await send("", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(mail),
  });
  await moveEmails(client, accountId, [emailId], sent.id, to);
  await queryClient.invalidateQueries({ queryKey: [accountId] });
};
