/** Die offenen Mails, die mir in gemeinsamen Postfächern zugewiesen sind, über alle hinweg. */
import { useQueries } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { useMe } from "@/directory/queries";
import { queryEmails } from "@/jmap/mail";
import { findRole } from "@/lib/mailboxes";
import { gaveNoAnswer } from "@/lib/query-answer";
import { TILE_ROWS } from "@/lib/start-tiles";
import { useAllMailboxes, useMailAccounts } from "@/mail-core/accounts";
import { combinedFolder, combinedSources } from "../mail/combined-folders";
import type { StartMail } from "./mail-tile";

/** `exists`: Zugewiesen wird nur in gemeinsamen Postfächern; ohne eins gibt es die Kachel nicht. */
export const useAssignedMails = (enabled: boolean) => {
  const client = useClient();
  const me = useMe();
  const mailboxes = useAllMailboxes();
  const accounts = useMailAccounts();
  // Dieselbe Bedingung wie der Ordner „Alle mir zugewiesenen“.
  const sources = combinedSources(combinedFolder("assigned"), accounts, mailboxes, me);
  const results = useQueries({
    queries: sources.map(({ account, filter }) => ({
      // Unter „emails“ des Kontos: Eine neue, erledigte oder verschobene Mail frischt sie auf.
      queryKey: [account.id, "emails", "assigned-start", me],
      queryFn: () => queryEmails(client, account.id, filter, 0, TILE_ROWS),
      enabled,
    })),
  });
  const mails = sources.flatMap(({ account }, index): StartMail[] =>
    (results[index]?.data?.emails ?? []).map((email) => {
      const boxes = mailboxes[account.id] ?? [];
      const inbox = findRole(boxes, "inbox")?.id;
      const inInbox = inbox !== undefined && email.mailboxIds[inbox];
      return {
        accountId: account.id,
        label: account.name,
        email,
        folder: inInbox ? "inbox" : (boxes.find(({ id }) => email.mailboxIds[id])?.id ?? "inbox"),
      };
    }),
  );
  return {
    exists: accounts.some((account) => !account.isPersonal),
    mails: mails
      .sort((a, b) => b.email.receivedAt.localeCompare(a.email.receivedAt))
      .slice(0, TILE_ROWS),
    total: results.reduce((sum, { data }) => sum + (data?.total ?? 0), 0),
    isPending: results.some((result) => result.isPending),
    noAnswer: results.some(gaveNoAnswer),
  };
};
