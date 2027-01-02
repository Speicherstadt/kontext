/** Fragt den Server, was ein Verschieben in ein anderes Postfach verlöre (lib/move-loss.ts). */
import { canAssignIn } from "@/lib/mailboxes";
import { type MoveLoss, moveLoss } from "@/lib/move-loss";
import type { JmapClient } from "./client";
import type { EmailSummary, Mailbox } from "./types";

type From = { accountId: string; ids: string[] };
type To = { accountId: string; mailboxId: string };

/**
 * Frisch geholt statt aus dem Zwischenspeicher: Die Notiz einer Kollegin oder eine geänderte Freigabe
 * kann gerade erst dazugekommen sein, und verloren wäre sie endgültig.
 */
export const loadMoveLoss = async (
  client: JmapClient,
  from: From,
  to: To,
): Promise<MoveLoss | null> => {
  const [folders, mails] = await Promise.all([
    client.call<{ list: Mailbox[] }>("Mailbox/get", {
      accountId: to.accountId,
      ids: [to.mailboxId],
      properties: ["myRights"],
    }),
    client.call<{ list: Pick<EmailSummary, "metadata">[] }>("Email/get", {
      accountId: from.accountId,
      ids: from.ids,
      properties: ["metadata"],
    }),
  ]);
  return folders.list.every(canAssignIn) ? null : moveLoss(mails.list);
};
