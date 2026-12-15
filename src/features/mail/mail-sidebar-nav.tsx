/**
 * Die Zeilen der linken Spalte (mail-sidebar.tsx): die Sammelordner, Standardordner, der
 * Ordnerbaum und „+“ für einen neuen Ordner. Die Abschnitte, in denen sie stehen, baut
 * mailboxes-nav.tsx.
 */
import { Link } from "@tanstack/react-router";
import {
  AlarmClock,
  Archive,
  File,
  Folder,
  Inbox,
  LockKeyhole,
  type LucideIcon,
  Plus,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { PlaceholderNav } from "@/components/ui/placeholder";
import { Tooltip } from "@/components/ui/tooltip";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { type AccountFolder, foldersWithRole } from "@/lib/inboxes";
import { type FolderNode, mailboxName, systemMailboxes } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { useSecureMessages } from "../secure/queries";
import { COMBINED_FOLDERS, type CombinedFolder } from "./combined-folders";
import { FolderRow } from "./folder-menu";
import type { useMailDrop } from "./mail-drag";
import { useAllMailboxes, useMailAccounts } from "./queries";
import { FoldButton } from "./sidebar-section";

const ROLE_ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
  flagged: Star,
  snoozed: AlarmClock,
  drafts: File,
  sent: Send,
  archive: Archive,
  junk: ShieldAlert,
  trash: Trash2,
};

export const navClass = (active: boolean) =>
  cn(
    "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] no-underline hover:bg-hover",
    // Eine Mail wird darüber gezogen (mail-drag.ts).
    "data-[drop-over]:bg-hover data-[drop-over]:text-fg data-[drop-over]:ring-1 data-[drop-over]:ring-accent",
    active ? "bg-subtle font-medium text-fg" : "text-muted",
  );

export const Count = ({ value }: { value: number }) =>
  value > 0 ? <span className="ml-auto font-mono text-[12px] text-muted">{value}</span> : null;

export type Folders = {
  accountId: string;
  /** Der offene Ordner, wenn er in diesem Postfach liegt; Ordner-IDs wiederholen sich über Postfächer. */
  mailbox: Mailbox | undefined;
  mailboxes: Mailbox[];
  /** Eins für die ganze Spalte: Es weiß, über welchem Eintrag eine Mail gezogen wird. */
  dropTarget: ReturnType<typeof useMailDrop>;
  /** Ebenen, um die die Zeilen eingerückt sind, für die Ordner unter einem anderen Postfach. */
  indent?: number;
};

/** Abstand links für eine Zeile auf dieser Ebene, damit die Symbole unter denen der Elternzeile stehen. */
const rowPadding = (level: number) => ({ paddingLeft: 10 + level * 18 });

/** Ein Standardordner; Entwürfe, Markiert und Wiedervorlage nehmen keine abgelegten Mails. */
export const SystemFolder = ({
  box,
  accountId,
  mailbox,
  mailboxes,
  dropTarget,
  indent = 0,
}: Folders & { box: Mailbox }) => {
  const Icon = ROLE_ICONS[box.role ?? ""] ?? Folder;
  const active = box.id === mailbox?.id;
  const takesNoMails = box.role === "drafts" || box.role === "flagged" || box.role === "snoozed";
  return (
    <FolderRow accountId={accountId} mailbox={box} mailboxes={mailboxes} activeId={mailbox?.id}>
      <Link
        to="/mail/$accountId/$mailboxId"
        params={{ accountId, mailboxId: box.id }}
        {...(takesNoMails ? {} : dropTarget({ accountId, mailboxId: box.id }, mailboxName(box)))}
        // Selbst gesetzt: Der Router markiert den Link nicht, wenn die Adresse nur „inbox“ sagt.
        aria-current={active ? "page" : undefined}
        className={cn(navClass(active), "flex-1")}
        style={indent ? rowPadding(indent) : undefined}
      >
        <Icon size={16} />
        <span>{mailboxName(box)}</span>
        {box.role === "inbox" || box.role === "junk" ? <Count value={box.unreadEmails} /> : null}
        {box.role === "drafts" || box.role === "snoozed" ? <Count value={box.totalEmails} /> : null}
      </Link>
    </FolderRow>
  );
};

/**
 * Die Sammelordner (combined-folders.ts), jeder nur, wenn mehr als ein Postfach einen Ordner
 * seiner Rolle hat; die offene Liste über alle Postfächer ist markiert.
 */
export const CombinedFolderLinks = ({ active }: { active: string | undefined }) => {
  const accounts = useMailAccounts();
  const mailboxes = useAllMailboxes();
  const shown = COMBINED_FOLDERS.map((folder) => ({
    folder,
    boxes: foldersWithRole(accounts, mailboxes, folder.role),
  })).filter(({ boxes }) => boxes.length > 1);
  if (!shown.length) return null;
  return (
    <div className="flex flex-col">
      {shown.map(({ folder, boxes }) => (
        <CombinedFolderLink
          key={folder.role}
          folder={folder}
          boxes={boxes}
          active={folder.role === active}
        />
      ))}
    </div>
  );
};

type LinkProps = { folder: CombinedFolder; boxes: AccountFolder[]; active: boolean };

const CombinedFolderLink = ({ folder, boxes, active }: LinkProps) => {
  const Icon = folder.icon;
  return (
    <Link
      to="/mail/$accountId/$mailboxId"
      params={{ accountId: "all", mailboxId: folder.role }}
      search={{}}
      aria-current={active ? "page" : undefined}
      className={navClass(active)}
    >
      <Icon size={16} />
      <span>{folder.title()}</span>
      {folder.countsUnread ? (
        <Count value={boxes.reduce((sum, { mailbox }) => sum + mailbox.unreadEmails, 0)} />
      ) : null}
    </Link>
  );
};

/** Die Standardordner des eigenen Postfachs und die verschlüsselten Nachrichten. */
export const StandardFolders = ({ isPending, ...folders }: Folders & { isPending: boolean }) => {
  const secure = useSecureMessages();
  return (
    <>
      {/* Nur Balken: „Lädt …“ sagt der Platzhalter der Liste einmal für die Seite. */}
      {isPending ? <PlaceholderNav count={7} /> : null}
      {systemMailboxes(folders.mailboxes).map((box) => (
        <SystemFolder key={box.id} box={box} {...folders} />
      ))}
      {secure.length ? (
        <Link to="/secure" search={{}} className={navClass(false)}>
          <LockKeyhole size={16} />
          <span>{m.secure_list_link()}</span>
          <Count value={secure.reduce((sum, message) => sum + message.unreadReplies, 0)} />
        </Link>
      ) : null}
    </>
  );
};

type Tree = Folders & { collapsed: ReadonlySet<string>; toggle: (id: string) => void };

/** Ein eigener Ordner mit seinen Unterordnern, die auf- und zuklappen. */
const FolderItem = ({ node, ...tree }: Tree & { node: FolderNode }) => {
  const { accountId, mailbox, mailboxes, collapsed, toggle, dropTarget, indent = 0 } = tree;
  const hasChildren = node.children.length > 0;
  const open = !collapsed.has(node.mailbox.id);
  return (
    <li>
      <FolderRow
        accountId={accountId}
        mailbox={node.mailbox}
        mailboxes={mailboxes}
        activeId={mailbox?.id}
      >
        <Link
          to="/mail/$accountId/$mailboxId"
          params={{ accountId, mailboxId: node.mailbox.id }}
          {...dropTarget({ accountId, mailboxId: node.mailbox.id }, node.mailbox.name)}
          className={cn(navClass(node.mailbox.id === mailbox?.id), "h-8 flex-1")}
          style={rowPadding(indent + node.depth)}
        >
          <Folder size={16} />
          <span className="truncate">{node.mailbox.name}</span>
          <Count value={node.mailbox.unreadEmails} />
        </Link>
        {hasChildren ? (
          <FoldButton
            open={open}
            label={node.mailbox.name}
            onClick={() => toggle(node.mailbox.id)}
          />
        ) : null}
      </FolderRow>
      {hasChildren && open ? (
        <ul className="m-0 list-none p-0">
          {node.children.map((child) => (
            <FolderItem key={child.mailbox.id} node={child} {...tree} />
          ))}
        </ul>
      ) : null}
    </li>
  );
};

/** Die eigenen Ordner eines Postfachs als Baum; zugeklappte Ordner bleiben es, bis die Seite verlassen wird. */
export const FolderTree = ({ tree, ...folders }: Folders & { tree: FolderNode[] }) => {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <ul className="m-0 list-none p-0">
      {tree.map((node) => (
        <FolderItem
          key={node.mailbox.id}
          node={node}
          collapsed={collapsed}
          toggle={toggle}
          {...folders}
        />
      ))}
    </ul>
  );
};

/** „+“ für einen neuen Ordner, an „Eigene Ordner“ und an der Zeile eines anderen Postfachs. */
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
        "flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg",
        className,
      )}
    >
      <Plus size={16} />
    </button>
  </Tooltip>
);
