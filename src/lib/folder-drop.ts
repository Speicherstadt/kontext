/**
 * Wohin ein eigener Ordner kommt, der in der linken Spalte auf einen anderen gezogen wird: davor
 * oder dahinter (auf dessen Ebene) oder hinein. Als Änderung für `Mailbox/set` (RFC 8621 §2.5).
 */
import type { Mailbox } from "@/model/jmap";
import { type FolderNode, findRole, ownFoldersIn, subfolders } from "./mailboxes";
import { joiningSortOrder, placeBeside, type Side, sameOrder, sortOrders } from "./reorder";

export type Spot = Side | "into";

export type FolderPatch = { name?: string; parentId?: string | null; sortOrder?: number };

/**
 * In einen anderen Ordner, dort ans Ende, wenn er von Hand sortiert ist: Die alte `sortOrder`
 * stünde sonst irgendwo dazwischen.
 */
export const movePatch = (
  mailbox: Mailbox,
  parentId: string | null,
  mailboxes: Mailbox[],
): FolderPatch => {
  if (parentId === mailbox.parentId) return { parentId };
  const sortOrder = joiningSortOrder(ownFoldersIn(parentId, mailboxes));
  return sortOrder === mailbox.sortOrder ? { parentId } : { parentId, sortOrder };
};

const mayChange = (mailbox: Mailbox) => mailbox.myRights?.mayRename !== false;
const takesFolders = (mailbox: Mailbox | undefined) => mailbox?.myRights?.mayCreateChild !== false;

type Drop = {
  moved: Mailbox;
  target: FolderNode;
  /** Die Ordner auf der Ebene von `target`, wie sie zu sehen sind, `target` eingeschlossen. */
  siblings: Mailbox[];
  spot: Spot;
  mailboxes: Mailbox[];
  /**
   * Ob von einer anderen Ebene etwas ganz nach oben darf: Stalwart erlaubt es nur Mitgliedern des
   * Kontos, nicht dem, dem es freigegeben ist (crates/jmap/src/mailbox/set.rs, `is_shared`).
   */
  topLevel: boolean;
};

/**
 * Der Elternordner für einen Ordner, der von einer anderen Ebene neben `target` kommt; undefined,
 * wo er nicht hin darf. Unter einen Standardordner wie den Posteingang kommt nichts, wie bei
 * „Verschieben“ (moveTargets).
 */
const parentBeside = ({ target, mailboxes, topLevel }: Drop): string | null | undefined => {
  const { parentId } = target.mailbox;
  if (target.depth === 0 && !topLevel) return undefined;
  if (target.depth === 0)
    return parentId !== null && parentId === findRole(mailboxes, "inbox")?.id ? undefined : null;
  return takesFolders(mailboxes.find((box) => box.id === parentId)) ? parentId : undefined;
};

const dropBeside = (drop: Drop, side: Side) => {
  const { moved, target, siblings } = drop;
  if (!siblings.every(mayChange)) return undefined;
  const ids = siblings.map((box) => box.id);
  const stays = ids.includes(moved.id);
  const parentId = stays ? moved.parentId : parentBeside(drop);
  const next = placeBeside(ids, moved.id, target.mailbox.id, side);
  if (parentId === undefined || sameOrder(next, ids)) return undefined;
  const byId = new Map([...siblings, moved].map((box) => [box.id, box]));
  const patches: Record<string, FolderPatch> = Object.fromEntries(
    Object.entries(sortOrders(next.flatMap((id) => byId.get(id) ?? []))).map(([id, sortOrder]) => [
      id,
      { sortOrder },
    ]),
  );
  return stays ? patches : { ...patches, [moved.id]: { ...patches[moved.id], parentId } };
};

/** Die Änderungen je Ordner; undefined, wo `moved` nicht hin darf oder schon ist. */
export const folderDrop = (drop: Drop): Record<string, FolderPatch> | undefined => {
  const { moved, target, spot, mailboxes } = drop;
  const own = [moved, ...subfolders(moved, mailboxes)].map((box) => box.id);
  // Nie in sich selbst oder einen seiner Unterordner (RFC 8621 §2: keine Kreise).
  if (!mayChange(moved) || own.includes(target.mailbox.id)) return undefined;
  if (spot !== "into") return dropBeside(drop, spot);
  return moved.parentId === target.mailbox.id || !takesFolders(target.mailbox)
    ? undefined
    : { [moved.id]: movePatch(moved, target.mailbox.id, mailboxes) };
};
