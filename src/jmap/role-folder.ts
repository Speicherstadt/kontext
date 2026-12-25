/** Ordner mit fester Rolle, die Stalwart nicht mitbringt und Kontext beim ersten Mal anlegt. */
import { findRole, type MailboxRole } from "@/lib/mailboxes";
import { SNOOZED_NAME } from "../../server/snooze/snooze";
import type { JmapClient } from "./client";
import { createMailbox } from "./mail-change";
import type { Mailbox } from "./types";

type Wanted = {
  role: MailboxRole;
  name: string;
  /** Die Rolle des Ordners, dessen Freigaben der neue übernimmt. */
  sharedLike: MailboxRole;
};

/** Der Ordner mit dieser Rolle; fehlt er, ein neuer mit den Freigaben von `sharedLike`. */
export const roleFolder = async (
  client: JmapClient,
  accountId: string,
  mailboxes: Mailbox[],
  { role, name, sharedLike }: Wanted,
): Promise<string> => {
  const existing = findRole(mailboxes, role);
  if (existing) return existing.id;
  const model = findRole(mailboxes, sharedLike);
  const { list } = await client.call<{ list: { shareWith?: Record<string, unknown> | null }[] }>(
    "Mailbox/get",
    { accountId, ids: model ? [model.id] : [], properties: ["shareWith"] },
  );
  const shareWith = list[0]?.shareWith ?? undefined;
  // Stalwart lehnt zwei Ordner gleichen Namens ab (crates/jmap/src/mailbox/set.rs).
  const taken = mailboxes.some(
    (mailbox) => !mailbox.parentId && mailbox.name.toLowerCase() === name.toLowerCase(),
  );
  return createMailbox(client, accountId, taken ? `${name} (Kontext)` : name, null, {
    role,
    shareWith,
  });
};

/**
 * Der Ordner „Wiedervorlage“, beim ersten Mal mit den Freigaben des Posteingangs: Dorthin kommen die
 * Mails zur gewählten Zeit zurück, wer sie hier sieht, sähe sie also ohnehin.
 */
export const snoozedFolder = (client: JmapClient, accountId: string, mailboxes: Mailbox[]) =>
  roleFolder(client, accountId, mailboxes, {
    role: "snoozed",
    name: SNOOZED_NAME,
    sharedLike: "inbox",
  });
