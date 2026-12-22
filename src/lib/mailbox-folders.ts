/**
 * Die Ordner eines Postfachs, wie die Seitenleiste sie unter seiner Kopfzeile zeigt, für das eigene
 * und jedes andere gleich: erst die Standardordner, dann die eigenen Ordner, die Unterordner des
 * Posteingangs vorn, wie bei Bulwark (bulwarkmail/webmail, lib/compact-shared-mailbox.ts).
 */
import type { Mailbox } from "@/model/jmap";
import { type FolderNode, findRole, folderTree, systemMailboxes } from "./mailboxes";

/**
 * Standardordner, die in anderen Postfächern nur erscheinen, solange Mails darin liegen. Bulwark
 * nennt Entwürfe, Geplant, Spam und Papierkorb; „Geplant“ ist in Kontext kein Ordner, an seiner
 * Stelle steht die Wiedervorlage, die ebenso Mails für später hält.
 */
const LISTED_WHEN_FILLED = new Set(["drafts", "snoozed", "junk", "trash"]);

export type MailboxFolders = {
  /**
   * Die Standardordner in der Reihenfolge von ROLE_ORDER, ohne einen eigenen Ordner des Servers für
   * markierte Mails: An seiner Stelle steht „Markiert“ (mail-sidebar-nav.tsx).
   */
  standard: Mailbox[];
  /** Erst die Unterordner des Posteingangs, dann die übrigen eigenen Ordner, je als Baum. */
  folders: FolderNode[];
};

/** `hideEmpty`: leere Entwürfe, Wiedervorlage, Spam und Papierkorb weglassen (andere Postfächer). */
export const mailboxFolders = (
  mailboxes: Mailbox[],
  { hideEmpty }: { hideEmpty: boolean },
): MailboxFolders => {
  const inboxId = findRole(mailboxes, "inbox")?.id;
  // folderTree setzt Unterordner des Posteingangs an die Wurzel, weil er selbst ein Standardordner ist.
  const tree = folderTree(mailboxes);
  const inInbox = (node: FolderNode) => inboxId !== undefined && node.mailbox.parentId === inboxId;
  return {
    standard: systemMailboxes(mailboxes).filter(
      (box) =>
        box.role !== "flagged" &&
        !(hideEmpty && LISTED_WHEN_FILLED.has(box.role ?? "") && box.totalEmails === 0),
    ),
    folders: [...tree.filter(inInbox), ...tree.filter((node) => !inInbox(node))],
  };
};
