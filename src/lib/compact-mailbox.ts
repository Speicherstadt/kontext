/**
 * Ein anderes Postfach als das eigene (info@, übergeben, per Vertretung) kompakt in der
 * Seitenleiste, nach Bulwark (bulwarkmail/webmail, lib/compact-shared-mailbox.ts): die Zeile ist
 * sein Posteingang, aufgeklappt folgen die Unterordner des Posteingangs, dann die eigenen Ordner
 * des Postfachs, dann die übrigen Standardordner.
 */
import type { Mailbox } from "@/model/jmap";
import { type FolderNode, findRole, folderTree, systemMailboxes } from "./mailboxes";

/**
 * Standardordner, die nur erscheinen, solange Mails darin liegen. Bulwark nennt Entwürfe, Geplant,
 * Spam und Papierkorb; „Geplant“ ist in Kontext kein Ordner, an seiner Stelle steht die
 * Wiedervorlage, die ebenso Mails für später hält.
 */
const LISTED_WHEN_FILLED = new Set(["drafts", "snoozed", "junk", "trash"]);

export type CompactMailbox = {
  inbox: Mailbox;
  /** Erst die Unterordner des Posteingangs, dann die übrigen eigenen Ordner, je als Baum. */
  folders: FolderNode[];
  /** Die Standardordner außer dem Posteingang, leere Entwürfe, Wiedervorlage, Spam, Papierkorb weg. */
  standard: Mailbox[];
};

/** Ohne Posteingang gibt es keine Zeile, für die das Postfach stehen könnte. */
export const compactMailbox = (mailboxes: Mailbox[]): CompactMailbox | undefined => {
  const inbox = findRole(mailboxes, "inbox");
  if (!inbox) return undefined;
  // folderTree setzt Unterordner des Posteingangs an die Wurzel, weil er selbst ein Standardordner ist.
  const tree = folderTree(mailboxes);
  const inInbox = (node: FolderNode) => node.mailbox.parentId === inbox.id;
  return {
    inbox,
    folders: [...tree.filter(inInbox), ...tree.filter((node) => !inInbox(node))],
    standard: systemMailboxes(mailboxes).filter(
      (box) =>
        box.role !== "inbox" && !(LISTED_WHEN_FILLED.has(box.role ?? "") && box.totalEmails === 0),
    ),
  };
};
