/**
 * Die Postfächer in der linken Spalte (mail-sidebar.tsx), jedes als einklappbarer Abschnitt
 * (sidebar-section.tsx): oben das eigene mit Standardordnern und „Eigene Ordner“, darunter
 * „Postfächer“ mit jedem anderen (gemeinsam wie info@, übergeben, per Vertretung freigegeben).
 * Wie Outlook, Thunderbird und Bulwark (bulwarkmail/webmail, components/layout/sidebar.tsx) alle
 * gleichzeitig, ohne das Postfach zu wechseln.
 */
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Tooltip } from "@/components/ui/tooltip";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { compactMailbox } from "@/lib/compact-mailbox";
import { type MailAccount, mailboxNotice } from "@/lib/mail-accounts";
import { findRole, folderTree, isSystemMailbox } from "@/lib/mailboxes";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { FolderRow } from "./folder-menu";
import {
  Count,
  type Folders,
  FolderTree,
  NewFolderButton,
  navClass,
  StandardFolders,
  SystemFolder,
} from "./mail-sidebar-nav";
import { useAllMailboxes, useMailAccounts } from "./queries";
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

/** Das eigene Postfach: Standardordner und darin „Eigene Ordner“, beide am Anfang offen. */
export const OwnMailboxNav = ({
  account,
  isPending,
  onNewFolder,
  ...folders
}: Folders & { account: MailAccount; isPending: boolean; onNewFolder: () => void }) => {
  const own = useOwnAddresses();
  const { mailbox } = folders;
  // Die volle Adresse, mit mehreren Adressen der Name der Person (lib/own-addresses.ts).
  const label = own.label(account);
  return (
    <nav aria-label={label} className="flex flex-col">
      <SidebarSection
        id="own"
        label={label}
        mailbox
        // Wie der Pfeil der anderen Postfächer; die Adresse allein trägt das Konto-Menü der App-Leiste.
        foldLabel={m.mail_folders_of({ name: label })}
        hint={ownMailboxHint(own.of(account.id))}
        folded={<Count value={inboxUnread(folders.mailboxes)} />}
        startsOpen
        holdsOpenFolder={mailbox !== undefined}
      >
        <StandardFolders isPending={isPending} {...folders} />
        <nav aria-label={m.mail_folders()} className="mt-3 flex flex-col">
          <SidebarSection
            id="own-folders"
            label={m.mail_folders()}
            startsOpen
            holdsOpenFolder={mailbox !== undefined && !isSystemMailbox(mailbox)}
            actions={<NewFolderButton label={m.mail_new_folder()} onClick={onNewFolder} />}
          >
            <FolderTree tree={folderTree(folders.mailboxes)} {...folders} />
          </SidebarSection>
        </nav>
      </SidebarSection>
    </nav>
  );
};

/** „Postfächer“ mit jedem anderen Postfach, zugeklappt je eine Zeile; ohne andere nichts. */
export const MailboxesNav = ({
  accountId,
  mailbox,
  unified,
  dropTarget,
  onNewFolder,
}: Pick<Folders, "accountId" | "mailbox" | "dropTarget"> & {
  unified: boolean;
  onNewFolder: (accountId: string) => void;
}) => {
  const others = useMailAccounts().filter((account) => !account.isPersonal);
  const folders = useAllMailboxes();
  const own = useOwnAddresses();
  if (others.length === 0) return null;
  const openIn = unified ? undefined : accountId;
  return (
    <nav aria-label={m.mail_mailboxes()} className="flex flex-col">
      <SidebarSection
        id="mailboxes"
        label={m.mail_mailboxes()}
        startsOpen
        holdsOpenFolder={others.some((account) => account.id === openIn)}
        folded={<Count value={sum(others.map((account) => inboxUnread(folders[account.id])))} />}
      >
        {others.map((account) => (
          <OtherMailboxNav
            key={account.id}
            account={account}
            // Die volle Adresse wie überall: ein nacktes „info@“ sagt den meisten nichts.
            label={own.label(account)}
            mailboxes={folders[account.id] ?? []}
            mailbox={account.id === openIn ? mailbox : undefined}
            openHere={account.id === openIn}
            dropTarget={dropTarget}
            onNewFolder={() => onNewFolder(account.id)}
          />
        ))}
      </SidebarSection>
    </nav>
  );
};

type OtherProps = Pick<Folders, "dropTarget" | "mailbox"> & {
  account: MailAccount;
  label: string;
  mailboxes: Mailbox[];
  /** Der offene Ordner liegt in diesem Postfach. */
  openHere: boolean;
  onNewFolder: () => void;
};

/**
 * Ein anderes Postfach, kompakt wie bei Bulwark (lib/compact-mailbox.ts): Die Zeile öffnet den
 * Posteingang, aufgeklappt folgen seine Ordner eine Ebene eingerückt. Eine abgelegte Mail kommt in
 * den Posteingang. Markiert ist die Zeile, solange der Posteingang offen ist, und zugeklappt,
 * solange irgendein Ordner des Postfachs offen ist.
 */
const OtherMailboxNav = ({
  account,
  label,
  mailboxes,
  mailbox,
  openHere,
  dropTarget,
  onNewFolder,
}: OtherProps) => {
  const compact = compactMailbox(mailboxes);
  const inbox = compact?.inbox;
  const folders = { accountId: account.id, mailbox, mailboxes, dropTarget, indent: 1 };
  const row = (active: boolean, current: "page" | "true" | undefined) => (
    <div className="group/mailbox flex min-w-0 flex-1 items-center">
      <Tooltip label={mailboxNotice(account) ?? label} side="right">
        <Link
          to="/mail/$accountId/$mailboxId"
          params={{ accountId: account.id, mailboxId: "inbox" }}
          data-tour={account.kind === "shared" ? "shared" : undefined}
          aria-current={current}
          {...(inbox ? dropTarget({ accountId: account.id, mailboxId: inbox.id }, label) : {})}
          className={cn(navClass(active), "min-w-0 flex-1")}
        >
          {/* Platz für den Pfeil, den SidebarSection darüberlegt. */}
          <span aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{label}</span>
          {inbox ? <Count value={inbox.unreadEmails} /> : null}
        </Link>
      </Tooltip>
      <NewFolderButton
        label={m.mail_new_folder_in({ name: label })}
        onClick={onNewFolder}
        // Am Desktop nur beim Überfahren oder mit der Tastatur, damit die Adresse Platz behält; am
        // Handy immer, auf Tablets mit Touch auch: Tailwinds hover gilt nur, wo das Gerät hovern kann.
        // Schmal statt versteckt: So bleibt er fokussierbar, und der Dialog kann den Fokus beim
        // Schließen an ihn zurückgeben (DESIGN.md, „Dialoge“).
        className="md:w-0 md:overflow-hidden md:group-focus-within/mailbox:w-6 md:group-hover/mailbox:w-6 pointer-coarse:w-6"
      />
    </div>
  );
  return (
    <SidebarSection
      id={`mailbox:${account.id}`}
      label={label}
      startsOpen={false}
      holdsOpenFolder={openHere}
      foldLabel={m.mail_folders_of({ name: label })}
      row={(marked) => {
        const inboxOpen = openHere && mailbox?.id === inbox?.id;
        // „page“ nur für den offenen Posteingang; zugeklappt steht die Zeile für einen anderen Ordner.
        const current = inboxOpen ? "page" : marked ? "true" : undefined;
        const active = marked || inboxOpen;
        return inbox ? (
          <FolderRow
            accountId={account.id}
            mailbox={inbox}
            mailboxes={mailboxes}
            activeId={mailbox?.id}
            menuName={label}
          >
            {row(active, current)}
          </FolderRow>
        ) : (
          row(active, current)
        );
      }}
    >
      {compact ? (
        // Führungslinie unter dem Pfeil: Sie zeigt, wo die Ordner dieses Postfachs enden.
        <div className="relative before:absolute before:inset-y-1 before:left-[17px] before:w-px before:bg-border">
          <FolderTree tree={compact.folders} {...folders} />
          {compact.standard.map((box) => (
            <SystemFolder key={box.id} box={box} {...folders} />
          ))}
        </div>
      ) : null}
    </SidebarSection>
  );
};
