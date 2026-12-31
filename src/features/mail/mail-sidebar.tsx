/**
 * Linke Spalte: neue Mail, die Sammelordner („Alle Posteingänge“, „Alle mir zugewiesenen“ …), das
 * eigene Postfach, die anderen Postfächer (alle gleich aufgebaut, mailboxes-nav.tsx), Kategorien,
 * Speicher. Der offene Ordner kann in jedem Postfach liegen. Am Handy ist sie ein eigener Bildschirm
 * im Gerüst der Mailliste (folder-screen.tsx).
 */
import { Link } from "@tanstack/react-router";
import { SquarePen } from "lucide-react";
import { useEffect, useState } from "react";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/components/use-media-query";
import type { Mailbox } from "@/jmap/types";
import { newFolderPlaces } from "@/lib/mailboxes";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { CategoryNav } from "../categories/category-nav";
import { CombinedFolderLinks } from "./combined-folder-links";
import { combinedFolder } from "./combined-folders";
import { FolderHits } from "./folder-hits";
import { FolderScreenHead } from "./folder-screen";
import { useMailDrop } from "./mail-drag";
import { navClass } from "./mail-sidebar-nav";
import { MailboxesNav, MailboxTree } from "./mailboxes-nav";
import { NewFolderDialog } from "./new-folder-dialog";
import { useAllMailboxes, useMailAccounts, useMailboxes } from "./queries";
import { StorageBar } from "./storage-bar";

type Props = {
  /** Das Postfach des offenen Ordners. */
  accountId: string;
  mailbox: Mailbox | undefined;
  /** Am Handy gerade der Bildschirm (`?folders=true`), statt der Liste. */
  open?: boolean;
  /** Eine Liste über alle Postfächer ist offen: ein Sammelordner (seine ID) oder die Suche. */
  view?: string;
  /** „Markiert“ des Postfachs `accountId` ist offen. */
  flagged?: boolean;
  /** Der Text der offenen Suche, um die Kategorie mit dieser Suche zu markieren. */
  query?: string;
};

/** Der Text im Knopf über der offenen Liste, damit er beim Wechsel gleich bleibt (merged-list.tsx). */
const useListLabel = ({ accountId, view }: Props) => {
  const own = useOwnAddresses();
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  if (view === "search") return m.search_title();
  if (view) return combinedFolder(view).title();
  return account ? own.label(account) : "";
};

const ComposeButton = ({ accountId, mailbox }: Props) => (
  <Button
    asChild
    variant="primary"
    className="h-9 w-full shrink-0"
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
);

/** Sammelordner, Postfächer mit ihren Bäumen und Kategorien, samt dem Dialog für einen neuen Ordner. */
const Folders = ({ accountId, mailbox, view, flagged = false, query }: Props) => {
  const unified = view !== undefined;
  const accounts = useMailAccounts();
  const account = accounts.find((candidate) => candidate.id === accountId);
  // Oben steht immer das eigene Postfach; bis die Konten bekannt sind, das offene.
  const ownAccount = accounts.find((candidate) => candidate.isPersonal);
  const ownId = ownAccount?.id ?? accountId;
  const { data: mailboxes = [], isPending } = useMailboxes(ownId);
  const own = useOwnAddresses();
  const dropTarget = useMailDrop();
  // Das Postfach, in dem der Dialog einen neuen Ordner anlegt, solange er offen ist.
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  return (
    <>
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
      {account && !account.isPersonal && !unified ? (
        <StorageBar accountId={accountId} mailboxLabel={own.label(account)} />
      ) : null}
      <CreateFolder
        accountId={creatingIn ?? ownId}
        open={creatingIn !== null}
        onClose={() => setCreatingIn(null)}
        openFolder={{ accountId, mailbox }}
      />
    </>
  );
};

const CreateFolder = ({
  accountId,
  open,
  onClose,
  openFolder,
}: {
  accountId: string;
  open: boolean;
  onClose: () => void;
  openFolder: Pick<Props, "accountId" | "mailbox">;
}) => {
  const allMailboxes = useAllMailboxes();
  const own = useOwnAddresses();
  // Der Dialog nennt das Postfach: Sein „+“ steht neben einer oft gekürzten Adresse.
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const { mailbox } = openFolder;
  return (
    <NewFolderDialog
      // Je Postfach neu: Ein übergeordneter Ordner aus einem Postfach gilt in keinem anderen.
      key={accountId}
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      accountId={accountId}
      title={account ? m.mail_new_folder_in({ name: own.label(account) }) : m.mail_new_folder()}
      places={newFolderPlaces(allMailboxes[accountId] ?? [], account?.mayCreateTopLevel)}
      defaultParentId={
        accountId === openFolder.accountId && mailbox && !mailbox.role ? mailbox.id : null
      }
    />
  );
};

export const MailSidebar = (props: Props) => {
  const { accountId, mailbox, open = false, view, flagged = false, query } = props;
  const phone = !useMediaQuery("(min-width: 768px)");
  const screen = open && phone;
  const label = useListLabel(props);
  const [text, setText] = useState("");
  // Die Spalte bleibt hinter der Liste stehen; beim nächsten Öffnen fängt der Filter leer an.
  useEffect(() => {
    if (!open) setText("");
  }, [open]);
  return (
    // -mr-px: Der Rahmen rechts (mail-layout.tsx) trennt nur Spalten; als Bildschirm so breit wie die Liste.
    <div className="flex h-full flex-col max-md:-mr-px max-md:bg-bg">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {screen ? <FolderScreenHead accountLabel={label} text={text} onText={setText} /> : null}
        <div className="flex flex-1 flex-col gap-5 px-3 py-4">
          {screen ? null : <ComposeButton {...props} />}
          {screen && text.trim() ? (
            <FolderHits text={text} open={{ accountId, mailbox, view, flagged, query }} />
          ) : (
            <Folders {...props} />
          )}
        </div>
      </div>
      {screen ? <TabBar /> : null}
    </div>
  );
};
