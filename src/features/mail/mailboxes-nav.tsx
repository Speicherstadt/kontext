/**
 * Die Postfächer in der linken Spalte (mail-sidebar.tsx), jedes gleich aufgebaut als einklappbarer
 * Abschnitt (sidebar-section.tsx): Kopfzeile mit Adresse, Ungelesenen im Posteingang, Pfeil und
 * „+“, darunter die Standardordner, eine dünne Linie und die eigenen Ordner. Oben das eigene
 * Postfach, darunter „Postfächer“ mit jedem anderen (gemeinsam wie info@, übergeben, per
 * Vertretung freigegeben). Wie Outlook, Thunderbird und Bulwark (bulwarkmail/webmail,
 * components/layout/sidebar.tsx) alle gleichzeitig, ohne das Postfach zu wechseln.
 */
import type { ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { type MailAccount, mailboxNotice } from "@/lib/mail-accounts";
import { mailboxFolders } from "@/lib/mailbox-folders";
import { mailboxOrderOf } from "@/lib/mailbox-order";
import { canCreateFolder, findRole, newFolderPlaces } from "@/lib/mailboxes";
import { mergeOrder } from "@/lib/reorder";
import { useSetMailboxOrder } from "@/mail-core/mailbox-order";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { MoreMenu } from "./folder-menu";
import { type Folders, FolderTree, NewFolderButton, StandardFolders } from "./mail-sidebar-nav";
import { useAllMailboxes, useMailAccounts } from "./queries";
import { DROP_LINE, type Reorder, ReorderItems, useReorder } from "./reorder";
import { Count } from "./sidebar-count";
import { SidebarSection } from "./sidebar-section";

/** Die Adressen des eigenen Postfachs, wenn es mehrere hat; sonst nichts. */
const ownMailboxHint = (addresses: string[]): ReactNode =>
  addresses.length > 1 ? (
    <span className="flex flex-col">
      <span className="font-medium">{m.mail_own_addresses()}</span>
      {addresses.map((address) => (
        <span key={address}>{address}</span>
      ))}
    </span>
  ) : undefined;

/** Ungelesene im Posteingang eines Postfachs, 0 solange seine Ordner nicht geladen sind. */
const inboxUnread = (mailboxes: Mailbox[] = []) => findRole(mailboxes, "inbox")?.unreadEmails ?? 0;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

type TreeProps = Pick<Folders, "dropTarget" | "mailbox" | "mailboxes"> & {
  /** „Markiert“ dieses Postfachs ist offen. */
  flagged: boolean;
  account: MailAccount;
  isPending: boolean;
  /** Der offene Ordner liegt in diesem Postfach. */
  openHere: boolean;
  onNewFolder: () => void;
  /** Umsortieren unter den anderen Postfächern; das eigene steht immer oben. */
  reorder?: Reorder;
};

/**
 * Knöpfe an der Kopfzeile: am Desktop nur beim Überfahren oder mit der Tastatur, damit die Adresse
 * Platz behält; am Handy immer, auf Tablets mit Touch auch: Tailwinds hover gilt nur, wo das Gerät
 * hovern kann. Schmal statt versteckt: So bleiben sie fokussierbar, und ein Dialog kann den Fokus
 * beim Schließen zurückgeben (DESIGN.md, „Dialoge“). Nur bei sichtbarem Fokus: Nach einem Mausklick
 * blieben sie sonst stehen, und die Zahl stünde nicht über denen der Ordner.
 */
const HEADING_BUTTON =
  "size-6 md:w-0 md:overflow-hidden md:group-has-focus-visible/section:w-6 md:group-hover/section:w-6 md:data-[state=open]:w-6 pointer-coarse:w-8 pointer-coarse:overflow-visible";

/**
 * Ein Postfach, das eigene wie jedes andere: Die Kopfzeile klappt nur auf und zu; zugeklappt ist
 * sie markiert, solange ein Ordner darin offen ist. Das eigene fängt offen an und zeigt auch leere
 * Standardordner und die verschlüsselten Nachrichten; die anderen fangen zu an.
 */
export const MailboxTree = ({
  account,
  isPending,
  openHere,
  flagged,
  onNewFolder,
  reorder,
  ...rest
}: TreeProps) => {
  const own = useOwnAddresses();
  // Die volle Adresse, bei mehreren Adressen der Name der Person (lib/own-addresses.ts); ein nacktes
  // „info@“ sagt den meisten nichts.
  const label = own.label(account);
  const menuLabel = m.mail_mailbox_menu({ name: label });
  const folders = { ...rest, accountId: account.id };
  const { standard, folders: tree } = mailboxFolders(rest.mailboxes, {
    hideEmpty: !account.isPersonal,
    openId: rest.mailbox?.id,
  });
  const creates = canCreateFolder(newFolderPlaces(rest.mailboxes, account.mayCreateTopLevel));
  // Steht nur einer da, ist er so breit wie „…“ an den Ordnern: Die Zahl steht dann über ihren.
  const button = cn(HEADING_BUTTON, !(creates && reorder) && "w-7 pointer-coarse:w-7");
  const hint = account.isPersonal
    ? (ownMailboxHint(own.of(account.id)) ?? label)
    : (mailboxNotice(account) ?? label);
  return (
    <nav
      aria-label={label}
      data-tour={account.kind === "shared" ? "shared" : undefined}
      data-drop-side={reorder?.drag.side}
      className={cn("flex flex-col", DROP_LINE)}
    >
      <SidebarSection
        id={account.isPersonal ? "own" : `mailbox:${account.id}`}
        label={label}
        mailbox={account.isPersonal ? "own" : "other"}
        // Nicht wie die Adresse: Die trägt am eigenen Postfach schon das Konto-Menü der App-Leiste.
        foldLabel={m.mail_folders_of({ name: label })}
        hint={hint}
        count={<Count value={inboxUnread(rest.mailboxes)} noMenu={!creates && !reorder} />}
        startsOpen={account.isPersonal}
        holdsOpenFolder={openHere}
        reorder={reorder && { ...reorder, menuLabel }}
        actions={
          <>
            {creates ? (
              <NewFolderButton
                label={m.mail_new_folder_in({ name: label })}
                onClick={onNewFolder}
                className={button}
              />
            ) : null}
            {reorder ? (
              <MoreMenu label={menuLabel} className={button}>
                <ReorderItems {...reorder.moves} />
              </MoreMenu>
            ) : null}
          </>
        }
      >
        <StandardFolders
          isPending={isPending}
          standard={standard}
          account={account}
          flagged={flagged}
          secure={account.isPersonal}
          {...folders}
        />
        {tree.length > 0 ? (
          <>
            {/* Blasser als die Haarlinien zwischen den Blöcken: Sie trennt nur innerhalb des Postfachs. */}
            <hr className="mx-2.5 my-1.5 border-0 border-t border-border/60" />
            <FolderTree tree={tree} {...folders} />
          </>
        ) : null}
      </SidebarSection>
    </nav>
  );
};

/** „Postfächer“ mit jedem anderen Postfach, zugeklappt je eine Kopfzeile; ohne andere nichts. */
export const MailboxesNav = ({
  accountId,
  mailbox,
  flagged,
  unified,
  dropTarget,
  onNewFolder,
}: Pick<Folders, "accountId" | "mailbox" | "dropTarget"> & {
  flagged: boolean;
  unified: boolean;
  onNewFolder: (accountId: string) => void;
}) => {
  const accounts = useMailAccounts();
  const others = accounts.filter((account) => !account.isPersonal);
  const ownId = accounts.find((account) => account.isPersonal)?.id ?? "";
  const folders = useAllMailboxes();
  const reorder = useReorder();
  const order = mailboxOrderOf(folders[ownId] ?? []);
  const setOrder = useSetMailboxOrder(ownId);
  const toast = useToast();
  const saveOrder = (ids: string[]) =>
    setOrder.mutate(mergeOrder(order, ids), {
      onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
    });
  const ids = others.map((account) => account.id);
  if (others.length === 0) return null;
  const openIn = unified ? undefined : accountId;
  return (
    <nav aria-label={m.mail_mailboxes()} className="flex flex-col">
      <SidebarSection
        id="mailboxes"
        label={m.mail_mailboxes()}
        startsOpen
        holdsOpenFolder={others.some((account) => account.id === openIn)}
        folded={
          <Count value={sum(others.map((account) => inboxUnread(folders[account.id])))} noMenu />
        }
      >
        <div className="flex flex-col gap-1">
          {others.map((account) => (
            <MailboxTree
              key={account.id}
              account={account}
              isPending={folders[account.id] === undefined}
              mailboxes={folders[account.id] ?? []}
              mailbox={account.id === openIn ? mailbox : undefined}
              openHere={account.id === openIn}
              flagged={flagged && account.id === openIn}
              dropTarget={dropTarget}
              onNewFolder={() => onNewFolder(account.id)}
              // Ohne die eigenen Ordner ist die gespeicherte Reihenfolge unbekannt und ginge verloren.
              reorder={folders[ownId] && reorder(account.id, ids, saveOrder)}
            />
          ))}
        </div>
      </SidebarSection>
    </nav>
  );
};
