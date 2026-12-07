/**
 * The mailboxes in the left column (mail-sidebar.tsx): the own one as a link to its inbox, every
 * other one (shared like info@, handed over, released by a deputy) as its inbox, which unfolds
 * into the account's standard and own folders. Like Outlook, Thunderbird and Bulwark
 * (bulwarkmail/webmail, lib/compact-shared-mailbox.ts), all of them at once, without switching.
 */
import { Link } from "@tanstack/react-router";
import { Users } from "lucide-react";
import type { ReactNode } from "react";
import { storedSet } from "@/components/stored-set";
import { Tooltip } from "@/components/ui/tooltip";
import type { Mailbox } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { type MailAccount, mailboxNotice } from "@/lib/mail-accounts";
import { findRole, folderTree, systemMailboxes } from "@/lib/mailboxes";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import {
  Count,
  FoldButton,
  type Folders,
  FolderTree,
  NewFolderButton,
  navClass,
  SystemFolder,
} from "./mail-sidebar-nav";
import { useAllMailboxes, useMailAccounts } from "./queries";

/** The mailboxes shown unfolded, per device; all start folded in (#428). */
const unfolded = storedSet("kontext.mail.unfoldedMailboxes");

/** The own mailbox's addresses, when it has several; else nothing. */
const ownMailboxHint = (addresses: string[]): ReactNode =>
  addresses.length > 1 ? (
    <span className="flex flex-col">
      <span className="font-medium">{m.mail_own_addresses()}</span>
      {addresses.map((address) => (
        <span key={address}>{address}</span>
      ))}
    </span>
  ) : undefined;

/**
 * The own mailbox, to its inbox (its folders are the column's top), and every other mailbox,
 * folded in or out; a mail dropped on a mailbox goes to its inbox.
 */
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
  const accounts = useMailAccounts();
  const folders = useAllMailboxes();
  const own = useOwnAddresses();
  if (accounts.length <= 1) return null;
  return (
    <nav aria-label={m.mail_mailboxes()} className="flex flex-col gap-px">
      <div className="px-2.5 pb-1.5 text-[12px] font-medium text-muted">{m.mail_mailboxes()}</div>
      {accounts.map((entry) => {
        const mailboxes = folders[entry.id] ?? [];
        // The full address, like everywhere else: a bare "info@" means nothing to most people.
        // The own mailbox with several addresses goes by the person's name (lib/own-addresses.ts).
        const label = own.label(entry);
        if (!entry.isPersonal)
          return (
            <SharedMailboxNav
              key={entry.id}
              account={entry}
              label={label}
              mailboxes={mailboxes}
              mailbox={!unified && entry.id === accountId ? mailbox : undefined}
              openHere={!unified && entry.id === accountId}
              dropTarget={dropTarget}
              onNewFolder={() => onNewFolder(entry.id)}
            />
          );
        const inbox = findRole(mailboxes, "inbox");
        return (
          <Tooltip key={entry.id} label={ownMailboxHint(own.of(entry.id))} side="right">
            <Link
              to="/mail/$accountId/$mailboxId"
              params={{ accountId: entry.id, mailboxId: "inbox" }}
              {...(inbox ? dropTarget({ accountId: entry.id, mailboxId: inbox.id }, label) : {})}
              className={navClass(false)}
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
              <span className="truncate">{label}</span>
            </Link>
          </Tooltip>
        );
      })}
    </nav>
  );
};

type SharedProps = Pick<Folders, "dropTarget" | "mailbox"> & {
  account: MailAccount;
  label: string;
  mailboxes: Mailbox[];
  /** The open folder is in this mailbox. */
  openHere: boolean;
  onNewFolder: () => void;
};

/**
 * A mailbox other than the own: its row opens the inbox; unfolded, its standard folders and its
 * own folders follow, one level in. The row is marked while its inbox is open, and while folded
 * in, whenever a folder of it is.
 */
const SharedMailboxNav = ({
  account,
  label,
  mailboxes,
  mailbox,
  openHere,
  dropTarget,
  onNewFolder,
}: SharedProps) => {
  const open = unfolded.useSet().has(account.id);
  const inbox = findRole(mailboxes, "inbox");
  const active = openHere && (!open || !mailbox || mailbox.id === inbox?.id);
  const folders = { accountId: account.id, mailbox, mailboxes, dropTarget, indent: 1 };
  return (
    <div className="flex flex-col gap-px">
      <div className="group/mailbox flex items-center">
        <Tooltip label={mailboxNotice(account)} side="right">
          <Link
            to="/mail/$accountId/$mailboxId"
            params={{ accountId: account.id, mailboxId: "inbox" }}
            data-tour={account.kind === "shared" ? "shared" : undefined}
            aria-current={active ? "page" : undefined}
            {...(inbox ? dropTarget({ accountId: account.id, mailboxId: inbox.id }, label) : {})}
            className={cn(navClass(active), "min-w-0 flex-1")}
          >
            <Users size={16} className="shrink-0" />
            <span className="truncate">{label}</span>
            {inbox ? <Count value={inbox.unreadEmails} /> : null}
          </Link>
        </Tooltip>
        {open ? (
          <NewFolderButton
            label={m.mail_new_folder_in({ name: label })}
            onClick={onNewFolder}
            // On a desktop only on hover or focus, so the address keeps its room; on a phone always,
            // and on a touch tablet too: Tailwind's hover only applies where the device can hover.
            className="md:hidden md:group-focus-within/mailbox:flex md:group-hover/mailbox:flex pointer-coarse:flex"
          />
        ) : null}
        <FoldButton open={open} label={label} onClick={() => unfolded.set(account.id, !open)} />
      </div>
      {open ? (
        <>
          {systemMailboxes(mailboxes)
            .filter((box) => box.role !== "inbox")
            .map((box) => (
              <SystemFolder key={box.id} box={box} {...folders} />
            ))}
          <FolderTree tree={folderTree(mailboxes)} {...folders} />
        </>
      ) : null}
    </div>
  );
};
