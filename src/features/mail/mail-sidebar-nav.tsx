/**
 * The left column's lists (mail-sidebar.tsx): the own mailbox's inbox and standard folders and its
 * own folders; the mailboxes are in mailboxes-nav.tsx.
 */
import { Link } from "@tanstack/react-router";
import {
  AlarmClock,
  Archive,
  ChevronDown,
  ChevronRight,
  File,
  Folder,
  Inbox,
  Layers,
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
import { type FolderNode, mailboxName, systemMailboxes } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { useSecureMessages } from "../secure/queries";
import { FolderRow } from "./folder-menu";
import type { useMailDrop } from "./mail-drag";
import { useInboxes } from "./queries";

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
    // A mail dragged over it (mail-drag.ts).
    "data-[drop-over]:bg-hover data-[drop-over]:text-fg data-[drop-over]:ring-1 data-[drop-over]:ring-accent",
    active ? "bg-subtle font-medium text-fg" : "text-muted",
  );

export const Count = ({ value }: { value: number }) =>
  value > 0 ? <span className="ml-auto font-mono text-[12px] text-muted">{value}</span> : null;

export type Folders = {
  accountId: string;
  /** The open folder, if it is in this account; mailbox ids repeat across accounts. */
  mailbox: Mailbox | undefined;
  mailboxes: Mailbox[];
  /** One for the whole column: it knows which entry a mail is dragged over. */
  dropTarget: ReturnType<typeof useMailDrop>;
  /** Levels the rows move in, for the folders under a shared mailbox. */
  indent?: number;
};

/** Left padding of a row on the given level, so the icons line up under the parent's. */
export const rowPadding = (level: number) => ({ paddingLeft: 10 + level * 18 });

/** A standard folder; drafts, flagged and Wiedervorlage take no dropped mails. */
export const SystemFolder = ({
  box,
  accountId,
  mailbox,
  mailboxes,
  dropTarget,
  indent = 0,
}: Folders & { box: Mailbox }) => {
  const Icon = ROLE_ICONS[box.role ?? ""] ?? Folder;
  const takesNoMails = box.role === "drafts" || box.role === "flagged" || box.role === "snoozed";
  return (
    <FolderRow accountId={accountId} mailbox={box} mailboxes={mailboxes} activeId={mailbox?.id}>
      <Link
        to="/mail/$accountId/$mailboxId"
        params={{ accountId, mailboxId: box.id }}
        {...(takesNoMails ? {} : dropTarget({ accountId, mailboxId: box.id }, mailboxName(box)))}
        className={cn(navClass(box.id === mailbox?.id), "flex-1")}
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

/** "Alle Posteingänge", the standard folders and the encrypted messages. */
export const InboxNav = ({
  view,
  isPending,
  ...folders
}: Folders & { view?: string; isPending: boolean }) => {
  const secure = useSecureMessages();
  const inboxes = useInboxes();
  return (
    <nav aria-label={m.mail_inbox()} className="flex flex-col gap-px">
      {inboxes.length > 1 ? (
        <Link
          to="/mail/$accountId/$mailboxId"
          params={{ accountId: "all", mailboxId: "inbox" }}
          search={{}}
          aria-current={view === "unified" ? "page" : undefined}
          className={navClass(view === "unified")}
        >
          <Layers size={16} />
          <span>{m.mail_all_inboxes()}</span>
          <Count value={inboxes.reduce((sum, inbox) => sum + inbox.mailbox.unreadEmails, 0)} />
        </Link>
      ) : null}
      {/* Bars only: the list's placeholder says "Lädt …" once for the page. */}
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
    </nav>
  );
};

type Tree = Folders & { collapsed: ReadonlySet<string>; toggle: (id: string) => void };

/** An own folder with its subfolders, which fold in and out. */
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

/** The chevron that folds a folder or a mailbox in and out. */
export const FoldButton = ({
  open,
  label,
  onClick,
}: {
  open: boolean;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-expanded={open}
    aria-label={label}
    onClick={onClick}
    className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover"
  >
    {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
  </button>
);

/** An account's own folders as a tree; folded-in folders last until the page is left. */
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

/** The own mailbox's folders, with "Neuer Ordner". */
export const FolderNav = ({
  onNewFolder,
  ...folders
}: Folders & { tree: FolderNode[]; onNewFolder: () => void }) => (
  <nav aria-label={m.mail_folders()} className="flex flex-col gap-px">
    <div className="flex items-center pr-1 pb-1.5 pl-2.5">
      <span className="flex-1 truncate text-[12px] font-medium text-muted">{m.mail_folders()}</span>
      <NewFolderButton label={m.mail_new_folder()} onClick={onNewFolder} />
    </div>
    <FolderTree {...folders} />
  </nav>
);

/** The "+" for a new folder, in the own folders' heading and on an unfolded shared mailbox. */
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
