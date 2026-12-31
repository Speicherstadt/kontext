/**
 * A folder's row in the sidebar with its menu behind "…" (on hover with a mouse, always on a
 * touch screen: a phone, where the sidebar is the folder screen, or a tablet) and on right-click.
 * Own folders can be renamed, moved and deleted; every folder with unread
 * mails can be marked read, every folder with mails saved as an .mbox file. What is offered
 * follows `folderActions` (src/lib/mailboxes.ts); own folders also change their place (reorder.tsx).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CheckCheck, Download, Ellipsis, FolderInput, Pencil, Trash2 } from "lucide-react";
import { type ComponentProps, type FormEvent, type ReactNode, useState } from "react";
import { useClient } from "@/auth/auth";
import { Button } from "@/components/ui/button";
import { ContextMenu } from "@/components/ui/context-menu";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { Select, type SelectOption } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { deleteMailboxes, markMailboxRead, updateMailbox } from "@/jmap/folders";
import { exportMailbox } from "@/jmap/mbox-export";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { downloadBlob } from "@/lib/download";
import { type FolderPatch, movePatch } from "@/lib/folder-drop";
import {
  type FolderPath,
  findRole,
  folderActions,
  folderPaths,
  mailboxName,
  moveTargets,
  subfolders,
} from "@/lib/mailboxes";
import { m } from "@/paraglide/messages";
import { DROP_INTO, type DragRow, type Moves, ReorderItems } from "./reorder";

type Props = {
  accountId: string;
  mailbox: Mailbox;
  mailboxes: Mailbox[];
  /** The open folder: when it is deleted, the inbox opens instead. */
  activeId: string | undefined;
  /**
   * Wie das Menü heißt, wenn die Zeile den Ordner anders nennt: Der Posteingang eines anderen
   * Postfachs steht als dessen Adresse da und hieße sonst wie der eigene.
   */
  menuName?: string;
  /** Umsortieren unter den Geschwistern; fehlt, wo es keine gibt oder die Rechte nicht reichen. */
  moves?: Moves;
  /** Ziehen: die Zeile selbst und was auf ihr landet. */
  drag?: DragRow["row"];
  /** Ablegen einer Mail, wie am Link: „…“ liegt mit der Maus unsichtbar über seinem Ende. */
  drop?: ComponentProps<"button">;
  children: ReactNode;
};

/** „…“ am Ende einer Zeile der linken Spalte: mit der Maus beim Überfahren, auf Touch-Geräten (Handy, Tablet) immer. */
export const MoreMenu = ({
  label,
  className,
  children,
  ...button
}: ComponentProps<"button"> & {
  label: string;
}) => (
  <MenuRoot>
    <MenuTrigger
      {...button}
      aria-label={label}
      className={cn(
        "tap-area flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg",
        className,
      )}
    >
      <Ellipsis size={16} />
    </MenuTrigger>
    <MenuContent aria-label={label}>{children}</MenuContent>
  </MenuRoot>
);

/**
 * Mit der Maus liegt „…“ über dem Ende der Zeile, und der Link macht ihm erst Platz, wenn es sich
 * zeigt: So stehen die Zahlen aller Zeilen und der Kopfzeile untereinander. Bei Touch steht es
 * immer daneben, damit ein Tippen dicht neben dem Menü den Ordner öffnet.
 */
const MENU_OVER_ROW =
  "md:pointer-fine:absolute md:pointer-fine:right-0 md:pointer-fine:opacity-0 md:pointer-fine:group-hover:opacity-100 focus-visible:opacity-100! data-[state=open]:opacity-100!";
const ROOM_FOR_MENU = [
  "md:pointer-fine:hover:[&>a]:pr-9 md:pointer-fine:has-[[aria-haspopup=menu]:focus-visible]:[&>a]:pr-9 md:pointer-fine:has-[[aria-haspopup=menu][data-state=open]]:[&>a]:pr-9",
  // Der Hintergrund bleibt, wenn die Maus vom Link auf „…“ geht oder sein Menü offen ist.
  "md:pointer-fine:hover:[&>a]:bg-hover md:pointer-fine:has-[[aria-haspopup=menu][data-state=open]]:[&>a]:bg-hover",
];

export const FolderRow = ({
  accountId,
  mailbox,
  mailboxes,
  activeId,
  menuName,
  moves,
  drag,
  drop,
  children,
}: Props) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<Dialogs | null>(null);
  const [busy, setBusy] = useState(false);
  const actions = folderActions(mailbox, mailboxes);
  const name = mailboxName(mailbox);

  if (!moves && !Object.values(actions).some(Boolean))
    return (
      <div {...drag} className={cn("relative flex items-center", DROP_INTO)}>
        {children}
      </div>
    );

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      setDialog(null);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: [accountId] });
    }
  };

  const remove = async () => {
    const ids = [mailbox, ...subfolders(mailbox, mailboxes)].map((box) => box.id);
    await deleteMailboxes(client, accountId, ids.reverse(), findRole(mailboxes, "trash")?.id);
    toast.show(m.mail_folder_deleted());
    if (activeId && ids.includes(activeId))
      void navigate({
        to: "/mail/$accountId/$mailboxId",
        params: { accountId, mailboxId: "inbox" },
      });
  };

  const exportFolder = async () => {
    toast.show(m.mail_folder_exporting());
    downloadBlob(await exportMailbox(client, accountId, mailbox.id), `${name}.mbox`);
  };

  const label = m.mail_folder_menu({ name: menuName ?? name });
  const items = (
    <FolderItems
      actions={actions}
      moves={moves}
      onMarkRead={() => void run(() => markMailboxRead(client, accountId, mailbox.id))}
      onExport={() => void run(exportFolder)}
      onDialog={setDialog}
    />
  );
  return (
    <ContextMenu label={label} menu={items}>
      <div {...drag} className={cn("group relative flex items-center", ROOM_FOR_MENU, DROP_INTO)}>
        {children}
        <MoreMenu {...drop} label={label} className={MENU_OVER_ROW}>
          {items}
        </MoreMenu>
        <FolderDialogs
          dialog={dialog}
          mailbox={mailbox}
          mailboxes={mailboxes}
          busy={busy}
          onClose={() => setDialog(null)}
          onSave={(patch) => void run(() => updateMailbox(client, accountId, mailbox.id, patch))}
          onDelete={() => void run(remove)}
        />
      </div>
    </ContextMenu>
  );
};

type Dialogs = "rename" | "move" | "delete";

/** Der Dialog, den ein Eintrag des Menüs geöffnet hat. */
const FolderDialogs = ({
  dialog,
  mailbox,
  mailboxes,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  dialog: Dialogs | null;
  mailbox: Mailbox;
  mailboxes: Mailbox[];
  busy: boolean;
  onClose: () => void;
  onSave: (patch: FolderPatch) => void;
  onDelete: () => void;
}) => {
  if (dialog === null) return null;
  if (dialog !== "delete")
    return (
      <EditFolderDialog
        kind={dialog}
        mailbox={mailbox}
        mailboxes={mailboxes}
        busy={busy}
        onClose={onClose}
        onSave={onSave}
      />
    );
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={m.mail_folder_delete_title({ name: mailboxName(mailbox) })}
      description={deleteHint(mailbox, mailboxes)}
    >
      <DialogActions>
        <Button variant="ghost" onClick={onClose}>
          {m.common_cancel()}
        </Button>
        <Button variant="danger" disabled={busy} onClick={onDelete}>
          {m.mail_folder_delete()}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

/** The entries, the same behind "…" and on right-click. */
const FolderItems = ({
  actions,
  moves,
  onMarkRead,
  onExport,
  onDialog,
}: {
  actions: ReturnType<typeof folderActions>;
  moves?: Moves;
  onMarkRead: () => void;
  onExport: () => void;
  onDialog: (dialog: Dialogs) => void;
}) => (
  <>
    {actions.markRead ? (
      <MenuItem onSelect={onMarkRead}>
        <CheckCheck size={16} /> {m.mail_mark_all_read()}
      </MenuItem>
    ) : null}
    {actions.exportMbox ? (
      <MenuItem onSelect={onExport}>
        <Download size={16} /> {m.mail_folder_export()}
      </MenuItem>
    ) : null}
    {actions.rename ? (
      <>
        <MenuItem onSelect={() => onDialog("rename")}>
          <Pencil size={16} /> {m.mail_folder_rename()}
        </MenuItem>
        <MenuItem onSelect={() => onDialog("move")}>
          <FolderInput size={16} /> {m.mail_folder_move()}
        </MenuItem>
      </>
    ) : null}
    {moves ? <ReorderItems {...moves} /> : null}
    {actions.remove ? (
      <MenuItem onSelect={() => onDialog("delete")} className="text-danger">
        <Trash2 size={16} /> {m.mail_folder_delete()}
      </MenuItem>
    ) : null}
  </>
);

/** What deleting takes along: the mails (to the Papierkorb) and the subfolders. */
const deleteHint = (mailbox: Mailbox, mailboxes: Mailbox[]): string | undefined => {
  const children = subfolders(mailbox, mailboxes);
  const mails = [mailbox, ...children].reduce((sum, box) => sum + box.totalEmails, 0);
  const parts = [
    mails === 1 ? m.mail_folder_delete_mails_one() : "",
    mails > 1 ? m.mail_folder_delete_mails({ count: mails }) : "",
    children.length ? m.mail_folder_delete_subfolders() : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : undefined;
};

type EditProps = {
  kind: "rename" | "move";
  mailbox: Mailbox;
  mailboxes: Mailbox[];
  busy: boolean;
  onClose: () => void;
  onSave: (patch: FolderPatch) => void;
};

const EditFolderDialog = ({ kind, mailbox, mailboxes, busy, onClose, onSave }: EditProps) => {
  const [name, setName] = useState(mailbox.name);
  const [parentId, setParentId] = useState(mailbox.parentId ?? "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (kind === "rename" && name.trim()) onSave({ name: name.trim() });
    if (kind === "move") onSave(movePatch(mailbox, parentId || null, mailboxes));
  };
  const title = kind === "rename" ? m.mail_folder_rename() : m.mail_folder_move();
  return (
    <Dialog open onOpenChange={onClose} title={`${mailbox.name}: ${title}`}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {kind === "rename" ? (
          <Label>
            {m.mail_new_folder_name()}
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} required />
          </Label>
        ) : (
          <ParentSelect
            value={parentId}
            onValueChange={setParentId}
            options={folderPaths(moveTargets(mailbox, mailboxes))}
          />
        )}
        <DialogActions>
          <Button variant="ghost" onClick={onClose}>
            {m.common_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {title}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

/** The folders as options, each with the path above it as hint. */
const parentOptions = (paths: FolderPath[]): SelectOption[] =>
  paths.map(({ mailbox, name, parent }) => ({
    value: mailbox.id,
    label: name,
    hint: parent,
  }));

/** The parent of a new or moved folder; "—" is the top level, left out where it is not allowed. */
export const ParentSelect = ({
  value,
  onValueChange,
  options,
  topLevel = true,
}: {
  value: string;
  onValueChange: (id: string) => void;
  options: FolderPath[];
  topLevel?: boolean;
}) => (
  <Label>
    {m.mail_folders()}
    <Select
      value={value}
      onValueChange={onValueChange}
      options={[...(topLevel ? [{ value: "", label: "—" }] : []), ...parentOptions(options)]}
    />
  </Label>
);
