/**
 * Die Zeilen der linken Spalte (mail-sidebar.tsx): Standardordner, der Ordnerbaum und „+“ für
 * einen neuen Ordner. Die Postfächer, in denen sie stehen, baut mailboxes-nav.tsx.
 */
import { useQuery } from "@tanstack/react-query";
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
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useClient } from "@/auth/auth";
import { PlaceholderNav } from "@/components/ui/placeholder";
import { Tooltip } from "@/components/ui/tooltip";
import { countEmails } from "@/jmap/mail";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import type { MailAccount } from "@/lib/mail-accounts";
import { type FolderNode, mailboxName } from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { useSecureMessages } from "../secure/queries";
import { combinedSources, FLAGGED } from "./combined-folders";
import { FolderRow } from "./folder-menu";
import type { useMailDrop } from "./mail-drag";
import { FoldButton } from "./sidebar-section";

const ROLE_ICONS: Record<string, LucideIcon> = {
  inbox: Inbox,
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
};

/** Abstand links für eine Zeile auf dieser Ebene, damit die Symbole unter denen der Elternzeile stehen. */
const rowPadding = (level: number) => ({ paddingLeft: 10 + level * 18 });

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
  const takesNoMails = box.role === "drafts" || box.role === "snoozed";
  return (
    <FolderRow accountId={accountId} mailbox={box} mailboxes={mailboxes} activeId={mailbox?.id}>
      <Link
        to="/mail/$accountId/$mailboxId"
        params={{ accountId, mailboxId: box.id }}
        {...(takesNoMails ? {} : dropTarget({ accountId, mailboxId: box.id }, mailboxName(box)))}
        // Selbst gesetzt: Der Router markiert den Link nicht, wenn die Adresse nur „inbox“ sagt.
        aria-current={active ? "page" : undefined}
        className={cn(navClass(active), "flex-1")}
      >
        <Icon size={16} />
        <span>{mailboxName(box)}</span>
        {box.role === "inbox" || box.role === "junk" ? <Count value={box.unreadEmails} /> : null}
        {box.role === "drafts" || box.role === "snoozed" ? <Count value={box.totalEmails} /> : null}
      </Link>
    </FolderRow>
  );
};

/** „Markiert“ eines Postfachs: die markierten Mails aus allen seinen Ordnern, mit ihrer Zahl. */
const FlaggedLink = ({
  account,
  mailboxes,
  active,
}: {
  account: MailAccount;
  mailboxes: Mailbox[];
  active: boolean;
}) => {
  const client = useClient();
  const filter = combinedSources(FLAGGED, [account], { [account.id]: mailboxes }, undefined)[0]
    ?.filter;
  // Derselbe Schlüssel wie „Alle Markierten“ (combined-folder-links.tsx): eine Abfrage für beide.
  const { data: count = 0 } = useQuery({
    queryKey: [account.id, "count", filter],
    queryFn: () => countEmails(client, account.id, filter!),
    enabled: Boolean(filter),
  });
  const Icon = FLAGGED.icon;
  return (
    <Link
      to="/mail/$accountId/$mailboxId"
      params={{ accountId: account.id, mailboxId: FLAGGED.id }}
      search={{}}
      aria-current={active ? "page" : undefined}
      className={navClass(active)}
    >
      <Icon size={16} />
      <span>{FLAGGED.title()}</span>
      <Count value={count} />
    </Link>
  );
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
      {/* Auch ohne Posteingang: Ein anderes Programm kann einen einzelnen Ordner freigeben. */}
      {isPending ? null : (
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
  const { accountId, mailbox, mailboxes, collapsed, toggle, dropTarget } = tree;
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
          style={rowPadding(node.depth)}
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
        "flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg",
        className,
      )}
    >
      <Plus size={16} />
    </button>
  </Tooltip>
);
