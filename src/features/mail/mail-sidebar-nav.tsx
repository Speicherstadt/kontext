/**
 * Die Zeilen der linken Spalte (mail-sidebar.tsx): Standardordner, der Ordnerbaum und „+“ für
 * einen neuen Ordner. Die Postfächer, in denen sie stehen, baut mailboxes-nav.tsx.
 */
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlarmClock,
  Archive,
  CalendarClock,
  File,
  Folder,
  Inbox,
  LockKeyhole,
  type LucideIcon,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { CSSProperties } from "react";
import { useClient } from "@/auth/auth";
import { PlaceholderNav } from "@/components/ui/placeholder";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/components/use-media-query";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { type FolderPatch, folderDrop, type Spot } from "@/lib/folder-drop";
import type { MailAccount } from "@/lib/mail-accounts";
import { topSiblings } from "@/lib/mailbox-folders";
import { canReorder, type FolderNode, mailboxName } from "@/lib/mailboxes";
import { sortOrders } from "@/lib/reorder";
import { m } from "@/paraglide/messages";
import { useSecureMessages } from "../secure/queries";
import { type CombinedFolder, FLAGGED, flaggedQuery, matchCount } from "./combined-folders";
import { FolderRow } from "./folder-menu";
import type { useMailDrop } from "./mail-drag";
import { useMailAccounts, useUpdateFolders } from "./queries";
import { DROP_LINE, type DragRow, type Moves, movesIn, useDragRows } from "./reorder";
import { FoldButton, setOpen, useFold } from "./sidebar-section";

const ROLE_ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
  snoozed: AlarmClock,
  drafts: File,
  scheduled: CalendarClock,
  sent: Send,
  archive: Archive,
  junk: ShieldAlert,
  trash: Trash2,
};

const WAITING = new Set(["drafts", "snoozed", "scheduled"]);

export const navClass = (active: boolean) =>
  cn(
    "flex h-8 pointer-coarse:h-11 items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] no-underline hover:bg-hover",
    // Vor einem langen Namen schrumpfte sonst das Symbol, und die Namen begännen versetzt.
    "[&>:first-child]:shrink-0",
    // Eine Mail wird darüber gezogen (mail-drag.ts).
    "data-[drop-over]:bg-hover data-[drop-over]:text-fg data-[drop-over]:ring-1 data-[drop-over]:ring-accent",
    active ? "bg-subtle font-medium text-fg" : "text-muted",
  );

/**
 * `noMenu`: Die Zeile hat kein „…“ (size-7). Wo es an den anderen immer steht, rückt die Zahl um
 * seine Breite ein (folder-menu.tsx); nicht die Zeile, sonst fehlte dem Namen der Platz.
 */
export const Count = ({ value, noMenu }: { value: number; noMenu?: boolean }) =>
  value > 0 ? (
    <span
      className={cn(
        "ml-auto font-mono text-[12px] text-muted",
        noMenu && "mr-7 md:pointer-fine:mr-0",
      )}
    >
      {value}
    </span>
  ) : null;

export type Folders = {
  accountId: string;
  /** Der offene Ordner, wenn er in diesem Postfach liegt; Ordner-IDs wiederholen sich über Postfächer. */
  mailbox: Mailbox | undefined;
  mailboxes: Mailbox[];
  /** Eins für die ganze Spalte: Es weiß, über welchem Eintrag eine Mail gezogen wird. */
  dropTarget: ReturnType<typeof useMailDrop>;
};

/** Abstand links für eine Zeile auf dieser Ebene, damit die Symbole unter denen der Elternzeile stehen. */
const LEVEL_INDENT = 18;
const rowPadding = (level: number) => ({ paddingLeft: 10 + level * LEVEL_INDENT });

/** Ein Standardordner; Entwürfe und Wiedervorlage nehmen keine abgelegten Mails. */
export const SystemFolder = ({
  box,
  accountId,
  mailbox,
  mailboxes,
  dropTarget,
}: Folders & { box: Mailbox }) => {
  const Icon = ROLE_ICONS[box.role ?? ""] ?? Folder;
  const active = box.id === mailbox?.id;
  // Entwürfe, Wiedervorlage und Geplant: Hier zählt, was wartet, und abgelegt wird nichts.
  const holdsWaiting = WAITING.has(box.role ?? "");
  const target = holdsWaiting ? {} : dropTarget({ accountId, mailboxId: box.id }, mailboxName(box));
  return (
    <FolderRow
      accountId={accountId}
      mailbox={box}
      mailboxes={mailboxes}
      activeId={mailbox?.id}
      drop={target}
    >
      <Link
        to="/mail/$accountId/$mailboxId"
        params={{ accountId, mailboxId: box.id }}
        {...target}
        // Selbst gesetzt: Der Router markiert den Link nicht, wenn die Adresse nur „inbox“ sagt.
        aria-current={active ? "page" : undefined}
        className={cn(navClass(active), "flex-1")}
      >
        <Icon size={16} />
        <span>{mailboxName(box)}</span>
        {box.role === "inbox" || box.role === "junk" ? <Count value={box.unreadEmails} /> : null}
        {holdsWaiting ? <Count value={box.totalEmails} /> : null}
      </Link>
    </FolderRow>
  );
};

/** Ein Eintrag, der Mails nach einer Bedingung zeigt (combined-folders.ts); `all`: alle Postfächer. */
export const FilterLink = ({
  accountId,
  folder,
  count,
  active,
}: {
  accountId: string;
  folder: CombinedFolder;
  count: number;
  active: boolean;
}) => {
  const Icon = folder.icon;
  return (
    <Link
      to="/mail/$accountId/$mailboxId"
      params={{ accountId, mailboxId: folder.id }}
      search={{}}
      aria-current={active ? "page" : undefined}
      className={navClass(active)}
    >
      <Icon size={16} />
      <span className="truncate">{folder.title()}</span>
      <Count value={count} noMenu />
    </Link>
  );
};

/**
 * „Markiert“ eines Postfachs mit der Zahl der Mails. In anderen Postfächern nur mit Mails, wie
 * Entwürfe und Spam (mailbox-folders.ts); offen bleibt es stehen, auch nach der letzten Markierung.
 */
const FlaggedLink = ({
  account,
  mailboxes,
  active,
}: {
  account: MailAccount;
  mailboxes: Mailbox[];
  active: boolean;
}) => {
  const { filter } = flaggedQuery(mailboxes);
  const { data: count = 0 } = useQuery(matchCount(useClient(), account.id, filter));
  if (!account.isPersonal && count === 0 && !active) return null;
  return <FilterLink accountId={account.id} folder={FLAGGED} count={count} active={active} />;
};

const isInbox = (box: Mailbox) => box.role === "inbox";

/**
 * Die Standardordner eines Postfachs, nach dem Posteingang „Markiert“; im eigenen dahinter die
 * verschlüsselten Nachrichten.
 */
export const StandardFolders = ({
  isPending,
  standard,
  account,
  flagged,
  secure: withSecure,
  ...folders
}: Folders & {
  isPending: boolean;
  standard: Mailbox[];
  account: MailAccount;
  /** „Markiert“ ist offen. */
  flagged: boolean;
  secure: boolean;
}) => {
  const secure = useSecureMessages();
  return (
    <>
      {/* Nur Balken: „Lädt …“ sagt der Platzhalter der Liste einmal für die Seite. */}
      {isPending ? <PlaceholderNav count={7} /> : null}
      {standard.filter(isInbox).map((box) => (
        <SystemFolder key={box.id} box={box} {...folders} />
      ))}
      {/* Auch ohne Posteingang: Ein anderes Programm kann einen einzelnen Ordner freigeben. Nicht
          ohne Ordner (sie laden oder fehlen): Dann zählte er Papierkorb und Spam mit. */}
      {folders.mailboxes.length === 0 ? null : (
        <FlaggedLink account={account} mailboxes={folders.mailboxes} active={flagged} />
      )}
      {standard
        .filter((box) => !isInbox(box))
        .map((box) => (
          <SystemFolder key={box.id} box={box} {...folders} />
        ))}
      {withSecure && secure.length ? (
        <Link to="/secure" search={{}} className={navClass(false)}>
          <LockKeyhole size={16} />
          <span className="truncate">{m.secure_list_link()}</span>
          <Count value={secure.reduce((sum, message) => sum + message.unreadReplies, 0)} noMenu />
        </Link>
      ) : null}
    </>
  );
};

/** Schlüssel des gespeicherten Zustands; Ordner-IDs wiederholen sich über Postfächer. */
const foldId = (accountId: string, mailboxId: string) => `folder:${accountId}:${mailboxId}`;

/** Ob der Ordner `id` irgendwo unter `node` liegt. */
const holds = (node: FolderNode, id: string): boolean =>
  node.children.some((child) => child.mailbox.id === id || holds(child, id));

type Tree = Folders & {
  /** Umsortieren und Ziehen eines Ordners; `siblings` sind die Ordner auf seiner Ebene. */
  arrange: (node: FolderNode, siblings: FolderNode[]) => { moves?: Moves; drag: DragRow };
};

/** Ein eigener Ordner mit seinen Unterordnern, die auf- und zuklappen. */
const FolderItem = ({
  node,
  siblings,
  ...tree
}: Tree & { node: FolderNode; siblings: FolderNode[] }) => {
  const { accountId, mailbox, mailboxes, dropTarget } = tree;
  const hasChildren = node.children.length > 0;
  const [open, toggle] = useFold(foldId(accountId, node.mailbox.id), true);
  // Wie an der Kopfzeile eines Postfachs: Zugeklappt steht der Ordner für den offenen darunter.
  const marked = !open && mailbox !== undefined && holds(node, mailbox.id);
  const active = node.mailbox.id === mailbox?.id;
  const target = dropTarget({ accountId, mailboxId: node.mailbox.id }, node.mailbox.name);
  const { moves, drag } = tree.arrange(node, siblings);
  return (
    <li
      data-drop-side={drag.side}
      className={DROP_LINE}
      style={{ "--drop-indent": `${node.depth * LEVEL_INDENT}px` } as CSSProperties}
    >
      <FolderRow
        accountId={accountId}
        mailbox={node.mailbox}
        mailboxes={mailboxes}
        activeId={mailbox?.id}
        moves={moves}
        drag={drag.row}
        drop={target}
      >
        {/* Der Pfeil steht in der Symbolspalte, neben dem Link, nicht darin. */}
        {hasChildren ? (
          <FoldButton
            open={open}
            label={node.mailbox.name}
            onClick={toggle}
            {...target}
            // Bei Touch ist die Trefferfläche größer als der Knopf: Daneben öffnet der Link.
            className="absolute top-0.5 focus-visible:z-10 pointer-coarse:top-2"
            style={{ left: rowPadding(node.depth).paddingLeft - 6 }}
          />
        ) : null}
        <Link
          to="/mail/$accountId/$mailboxId"
          params={{ accountId, mailboxId: node.mailbox.id }}
          {...target}
          aria-current={marked ? "true" : undefined}
          className={cn(navClass(active), "h-8 min-w-0 flex-1", marked && "bg-subtle text-fg")}
          style={rowPadding(node.depth)}
        >
          {hasChildren ? <span className="size-4 shrink-0" /> : <Folder size={16} />}
          <span className="truncate">{node.mailbox.name}</span>
          <Count value={node.mailbox.unreadEmails} />
        </Link>
      </FolderRow>
      {hasChildren && open ? (
        <ul className="m-0 list-none p-0">
          {node.children.map((child) => (
            <FolderItem key={child.mailbox.id} node={child} siblings={node.children} {...tree} />
          ))}
        </ul>
      ) : null}
    </li>
  );
};

/** Ordner eines Postfachs umsortieren und verschieben; geht es schief, sagt es ein Hinweis. */
const useArrangeFolders = (
  accountId: string,
  mailboxes: Mailbox[],
  /** Klappt den Ordner auf, in den einer gezogen wurde: Sonst verschwände er ohne Spur. */
  unfold: (id: string) => void,
): Tree["arrange"] => {
  const dragRow = useDragRows();
  const update = useUpdateFolders(accountId);
  const toast = useToast();
  const phone = !useMediaQuery("(min-width: 768px)");
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const topLevel = account?.kind !== "handedOver";
  // `mutate` meldete bei zwei schnellen Zügen nur den letzten, auch keinen Fehler des ersten.
  const save = (patches: Record<string, FolderPatch>, onSuccess?: () => void) =>
    void update
      .mutateAsync(patches)
      .then(onSuccess, (error: Error) =>
        toast.show(m.common_error({ message: error.message }), "error"),
      );
  const byId = new Map(mailboxes.map((box) => [box.id, box]));
  const saveOrder = (ids: string[]) => {
    const orders = sortOrders(ids.flatMap((id) => byId.get(id) ?? []));
    save(Object.fromEntries(Object.entries(orders).map(([id, sortOrder]) => [id, { sortOrder }])));
  };
  return (node, siblingNodes) => {
    const siblings = siblingNodes.map((sibling) => sibling.mailbox);
    const { id, name, myRights } = node.mailbox;
    const drop = (dragged: string, spot: Spot) => {
      const moved = byId.get(dragged);
      const patches =
        moved && folderDrop({ moved, target: node, siblings, spot, mailboxes, topLevel });
      if (!patches) return undefined;
      if (spot !== "into") return () => save(patches);
      return () => {
        unfold(id);
        save(patches, () => toast.show(m.mail_moved({ folder: name })));
      };
    };
    return {
      moves: canReorder(siblings)
        ? movesIn(
            id,
            siblings.map((box) => box.id),
            saveOrder,
          )
        : undefined,
      // Am Handy bleibt das Menü, wie an der Kopfzeile (sidebar-section.tsx).
      drag: dragRow(id, drop, !phone && myRights?.mayRename !== false),
    };
  };
};

/** Die eigenen Ordner eines Postfachs als Baum. */
export const FolderTree = ({ tree, ...folders }: Folders & { tree: FolderNode[] }) => {
  const arrange = useArrangeFolders(folders.accountId, folders.mailboxes, (id) =>
    setOpen(foldId(folders.accountId, id), true, true),
  );
  return (
    <ul className="m-0 list-none p-0">
      {tree.map((node) => (
        <FolderItem
          key={node.mailbox.id}
          node={node}
          siblings={topSiblings(node, tree, folders.mailboxes)}
          arrange={arrange}
          {...folders}
        />
      ))}
    </ul>
  );
};

/** „+“ für einen neuen Ordner an der Kopfzeile eines Postfachs. */
export const NewFolderButton = ({
  label,
  onClick,
  className,
}: {
  label: string;
  onClick: () => void;
  className?: string;
}) => (
  <Tooltip label={label}>
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "tap-area flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg",
        className,
      )}
    >
      <Plus size={16} />
    </button>
  </Tooltip>
);
