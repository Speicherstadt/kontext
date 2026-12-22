/**
 * Linke Spalte: neue Mail, die Sammelordner („Alle Posteingänge“, „Alle mir zugewiesenen“ …), das
 * eigene Postfach, die anderen Postfächer (alle gleich aufgebaut, mailboxes-nav.tsx), Kategorien,
 * Speicher. Der offene Ordner kann in jedem Postfach liegen.
 */
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, SquarePen } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { formatSize } from "@/lib/format";
import { type FolderNode, flattenTree, folderTree } from "@/lib/mailboxes";
import { storageLevel } from "@/lib/storage";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { CategoryNav } from "../categories/category-nav";
import { CombinedFolderLinks } from "./combined-folder-links";
import { ParentSelect } from "./folder-menu";
import { useMailDrop } from "./mail-drag";
import { navClass } from "./mail-sidebar-nav";
import { MailboxesNav, MailboxTree } from "./mailboxes-nav";
import {
  useAllMailboxes,
  useCreateMailbox,
  useMailAccounts,
  useMailboxes,
  useQuota,
} from "./queries";

type Props = {
  /** Das Postfach des offenen Ordners. */
  accountId: string;
  mailbox: Mailbox | undefined;
  /** Eine Liste über alle Postfächer ist offen: ein Sammelordner (seine ID) oder die Suche. */
  view?: string;
  /** „Markiert“ des Postfachs `accountId` ist offen. */
  flagged?: boolean;
  /** Der Text der offenen Suche, um die Kategorie mit dieser Suche zu markieren. */
  query?: string;
};

const BACK_CLASS =
  "flex size-9 items-center justify-center rounded-lg text-muted hover:bg-hover md:hidden";

/**
 * Am Handy: zurück zur Liste, aus der der Ordner-Bildschirm geöffnet wurde. Eine Liste über alle
 * Postfächer (Sammelordner, Suche) und „Markiert“ ist dieselbe Seite ohne den Ordner-Bildschirm (#561).
 */
const BackLink = ({
  accountId,
  mailbox,
  unified,
}: {
  accountId: string;
  mailbox: Mailbox | undefined;
  unified: boolean;
}) =>
  unified ? (
    <Link
      to="."
      search={(prev) => ({ ...prev, folders: undefined })}
      aria-label={m.mail_back()}
      className={BACK_CLASS}
    >
      <ChevronLeft size={20} />
    </Link>
  ) : (
    <Link
      to="/mail/$accountId/$mailboxId"
      params={{ accountId, mailboxId: mailbox?.id ?? "inbox" }}
      search={{}}
      aria-label={m.mail_back()}
      className={BACK_CLASS}
    >
      <ChevronLeft size={20} />
    </Link>
  );

export const MailSidebar = ({ accountId, mailbox, view, flagged = false, query }: Props) => {
  const unified = view !== undefined;
  const accounts = useMailAccounts();
  const account = accounts.find((candidate) => candidate.id === accountId);
  // Oben steht immer das eigene Postfach; bis die Konten bekannt sind, das offene.
  const ownAccount = accounts.find((candidate) => candidate.isPersonal);
  const ownId = ownAccount?.id ?? accountId;
  const { data: mailboxes = [], isPending } = useMailboxes(ownId);
  const allMailboxes = useAllMailboxes();
  const own = useOwnAddresses();
  const dropTarget = useMailDrop();
  // Das Postfach, in dem der Dialog einen neuen Ordner anlegt, solange er offen ist.
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const shared = account && !account.isPersonal && !unified;
  const createIn = creatingIn ?? ownId;
  const createTree = folderTree(createIn === ownId ? mailboxes : (allMailboxes[createIn] ?? []));
  // Der Dialog nennt das Postfach: Sein „+“ steht neben einer oft gekürzten Adresse.
  const createAccount = accounts.find((candidate) => candidate.id === createIn);
  const createTitle = createAccount
    ? m.mail_new_folder_in({ name: own.label(createAccount) })
    : m.mail_new_folder();
  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto px-3 py-4">
      <div className="flex items-center gap-2">
        <BackLink accountId={accountId} mailbox={mailbox} unified={unified || flagged} />
        <Button
          asChild
          variant="primary"
          className="h-9 flex-1"
          title={m.mail_compose()}
          shortcut="compose"
        >
          <Link
            data-tour="compose"
            to="/mail/$accountId/$mailboxId"
            params={{ accountId, mailboxId: mailbox?.id ?? "inbox" }}
            search={{ compose: "new" }}
          >
            <SquarePen size={16} /> {m.mail_compose()}
          </Link>
        </Button>
      </div>
      {/* Haarlinien zwischen den Blöcken: Sammelordner, eigenes Postfach, Postfächer, Kategorien. */}
      <div className="flex flex-col gap-4 [&>*+*]:border-t [&>*+*]:border-border [&>*+*]:pt-4">
        <CombinedFolderLinks active={view} />
        {ownAccount ? (
          <MailboxTree
            account={ownAccount}
            isPending={isPending}
            mailboxes={mailboxes}
            mailbox={ownId === accountId && !unified ? mailbox : undefined}
            openHere={ownId === accountId && !unified}
            flagged={flagged && ownId === accountId}
            dropTarget={dropTarget}
            onNewFolder={() => setCreatingIn(ownId)}
          />
        ) : null}
        <MailboxesNav
          accountId={accountId}
          mailbox={mailbox}
          flagged={flagged}
          unified={unified}
          dropTarget={dropTarget}
          onNewFolder={setCreatingIn}
        />
      </div>
      {account ? (
        <div className="border-t border-border pt-4">
          <CategoryNav
            accountId={account.id}
            mailbox={account.name}
            mailboxLabel={own.label(account)}
            activeQuery={view === "search" ? query : undefined}
            navClass={navClass}
          />
        </div>
      ) : null}
      <div className="flex-1" />
      {/* The own mailbox's storage is the ring around the avatar (account-avatar.tsx). */}
      {shared ? <StorageBar accountId={accountId} /> : null}
      <NewFolderDialog
        // Je Postfach neu: Ein übergeordneter Ordner aus einem Postfach gilt in keinem anderen.
        key={createIn}
        open={creatingIn !== null}
        onOpenChange={(open) => {
          if (!open) setCreatingIn(null);
        }}
        accountId={createIn}
        title={createTitle}
        parents={flattenTree(createTree)}
        defaultParentId={createIn === accountId && mailbox && !mailbox.role ? mailbox.id : null}
      />
    </div>
  );
};

const StorageBar = ({ accountId }: { accountId: string }) => {
  const { data: quota } = useQuota(accountId);
  if (!quota) return null;
  const level = storageLevel(quota.used, quota.limit);
  return (
    <div className="flex flex-col gap-2 px-2.5">
      {level ? (
        <div className="h-1 overflow-hidden rounded-full bg-subtle">
          <div
            className={cn(
              "h-full rounded-full",
              level.tone === "full" ? "bg-danger" : level.tone === "warn" ? "bg-warn" : "bg-muted",
            )}
            style={{ width: `${Math.max(level.percent, 1.5)}%` }}
          />
        </div>
      ) : null}
      <div className="text-[12px] text-muted">
        {quota.limit
          ? m.mail_storage({ used: formatSize(quota.used), total: formatSize(quota.limit) })
          : formatSize(quota.used)}
      </div>
    </div>
  );
};

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  title: string;
  parents: FolderNode[];
  defaultParentId: string | null;
};

const NewFolderDialog = ({
  open,
  onOpenChange,
  accountId,
  title,
  parents,
  defaultParentId,
}: DialogProps) => {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<string>(defaultParentId ?? "");
  const create = useCreateMailbox(accountId);
  const toast = useToast();
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await create.mutateAsync({ name: name.trim(), parentId: parentId || null });
      setName("");
      onOpenChange(false);
      void navigate({ to: ".", search: (prev) => ({ ...prev, folders: undefined }) });
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setParentId(defaultParentId ?? "");
        onOpenChange(next);
      }}
      title={title}
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Label>
          {m.mail_new_folder_name()}
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} required />
        </Label>
        {parents.length > 0 ? (
          <ParentSelect value={parentId} onValueChange={setParentId} options={parents} />
        ) : null}
        <DialogActions>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m.contacts_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            {m.mail_new_folder()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
