/**
 * Die Treffer von „Ordner filtern“ (folder-screen.tsx) als flache Liste: Sammelordner, die Ordner
 * aller Postfächer, auch der zugeklappten, und die Kategorien des offenen Postfachs. Es stehen
 * dieselben Einträge mit denselben Zahlen da wie in der Seitenleiste.
 */
import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";
import { useClient } from "@/auth/auth";
import { COLOR_DOT } from "@/components/ui/color-choice";
import type { Mailbox } from "@/jmap/types";
import { COLOR_STYLES, categorySearch } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { type FolderEntry, filterFolders } from "@/lib/folder-filter";
import type { MailAccount } from "@/lib/mail-accounts";
import { mailboxFolders } from "@/lib/mailbox-folders";
import { flattenTree, folderPaths, mailboxName } from "@/lib/mailboxes";
import { useOwnAddresses } from "@/mail-core/own-addresses";
import { m } from "@/paraglide/messages";
import { useCategories } from "../categories/queries";
import { useSecureMessages } from "../secure/queries";
import { useListedCombined } from "./combined-folder-links";
import { FLAGGED, flaggedQuery, matchCount } from "./combined-folders";
import { boxCount, folderIcon } from "./folder-looks";
import { navClass } from "./mail-sidebar-nav";
import { useAllMailboxes, useMailAccounts } from "./queries";
import { Count } from "./sidebar-count";

export type OpenFolder = {
  accountId: string;
  mailbox: Mailbox | undefined;
  view?: string;
  flagged: boolean;
  query?: string;
};

type Entry = FolderEntry & {
  icon: ReactNode;
  count: number;
  accountId: string;
  mailboxId: string;
  /** Eine Kategorie öffnet die Suche nach ihr. */
  q?: string;
  /** „Vertraulich gesendet“ liegt in keinem Postfach. */
  secure?: boolean;
  active: boolean;
};

const placeOf = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ");

const useCombinedEntries = (view: string | undefined): Entry[] =>
  useListedCombined(view).map(({ folder, count }) => ({
    name: folder.title(),
    icon: <folder.icon size={16} className="shrink-0" />,
    count,
    accountId: "all",
    mailboxId: folder.id,
    active: folder.id === view,
  }));

const isInbox = (box: Mailbox) => box.role === "inbox";

/** „Markiert“ und die Ordner eines Postfachs, wie sie sein Baum zeigt (mailboxes-nav.tsx). */
const mailboxEntries = (
  account: MailAccount,
  mailboxes: Mailbox[],
  { label, marked, open }: { label?: string; marked: number; open: OpenFolder },
): Entry[] => {
  const here = open.view === undefined && open.accountId === account.id;
  const openId = here ? open.mailbox?.id : undefined;
  const { standard, folders } = mailboxFolders(mailboxes, {
    hideEmpty: !account.isPersonal,
    openId,
  });
  const entryOf = (box: Mailbox, parent?: string): Entry => {
    const Icon = folderIcon(box);
    return {
      name: mailboxName(box),
      place: placeOf(label, parent),
      icon: <Icon size={16} className="shrink-0" />,
      count: boxCount(box),
      accountId: account.id,
      mailboxId: box.id,
      active: box.id === openId,
    };
  };
  const flagged: Entry = {
    name: FLAGGED.title(),
    place: label,
    icon: <FLAGGED.icon size={16} className="shrink-0" />,
    count: marked,
    accountId: account.id,
    mailboxId: FLAGGED.id,
    active: here && open.flagged,
  };
  const showsFlagged = mailboxes.length > 0 && (account.isPersonal || marked > 0 || flagged.active);
  return [
    ...standard.filter(isInbox).map((box) => entryOf(box)),
    ...(showsFlagged ? [flagged] : []),
    ...standard.filter((box) => !isInbox(box)).map((box) => entryOf(box)),
    ...folderPaths(flattenTree(folders)).map(({ mailbox, parent }) => entryOf(mailbox, parent)),
  ];
};

const useMailboxEntries = (open: OpenFolder): Entry[] => {
  const client = useClient();
  const own = useOwnAddresses();
  const all = useAllMailboxes();
  const accounts = useMailAccounts();
  const sorted = [
    ...accounts.filter((account) => account.isPersonal),
    ...accounts.filter((account) => !account.isPersonal),
  ];
  const marked = useQueries({
    queries: sorted.map((account) => ({
      ...matchCount(client, account.id, flaggedQuery(all[account.id] ?? []).filter),
      // Ohne Ordner zählte die Abfrage Papierkorb und Spam mit.
      enabled: Boolean(all[account.id]?.length),
    })),
  });
  return sorted.flatMap((account, index) =>
    mailboxEntries(account, all[account.id] ?? [], {
      label: account.isPersonal ? undefined : own.label(account),
      marked: marked[index]?.data ?? 0,
      open,
    }),
  );
};

/** „Vertraulich gesendet“, wie in der Seitenleiste nur, wenn es etwas gibt. */
const useSecureEntries = (): Entry[] => {
  const secure = useSecureMessages();
  if (!secure.length) return [];
  return [
    {
      name: m.secure_list_link(),
      icon: <LockKeyhole size={16} className="shrink-0" />,
      count: secure.reduce((sum, message) => sum + message.unreadReplies, 0),
      accountId: "",
      mailboxId: "secure",
      secure: true,
      active: false,
    },
  ];
};

const useCategoryEntries = ({ accountId, view, query }: OpenFolder): Entry[] => {
  const own = useOwnAddresses();
  const account = useMailAccounts().find((candidate) => candidate.id === accountId);
  const categories = useCategories(accountId);
  if (!account) return [];
  return categories.map((category) => {
    const q = categorySearch(category, account.name);
    return {
      name: category.name,
      place: placeOf(m.categories_title(), account.isPersonal ? undefined : own.label(account)),
      icon: (
        <span
          aria-hidden="true"
          className={cn("mx-[3px] size-2.5", COLOR_DOT, COLOR_STYLES[category.color].dot)}
        />
      ),
      count: 0,
      accountId: "all",
      mailboxId: "search",
      q,
      active: view === "search" && query === q,
    };
  });
};

const resultText = (count: number, text: string): string => {
  if (count === 0) return m.mail_folder_filter_none({ text: text.trim() });
  return count === 1 ? m.search_results_one() : m.search_results({ count });
};

const Hit = ({
  hit: { name, place, icon, count, accountId, mailboxId, q, secure, active },
}: {
  hit: Entry;
}) => {
  const target = secure
    ? ({ to: "/secure", search: {} } as const)
    : ({
        to: "/mail/$accountId/$mailboxId",
        params: { accountId, mailboxId },
        search: q ? { q } : {},
      } as const);
  return (
    <li>
      <Link {...target} aria-current={active ? "page" : undefined} className={navClass(active)}>
        {icon}
        <span className={cn("truncate", place ? "max-w-[70%] shrink-0" : "min-w-0")}>{name}</span>
        {place ? <span className="min-w-0 truncate text-[12px] text-muted">{place}</span> : null}
        <Count value={count} />
      </Link>
    </li>
  );
};

/** Bei leerem Feld nur die Statuszeile; die Ordner zeigt dann mail-sidebar.tsx. */
export const FolderHits = ({ text, open }: { text: string; open: OpenFolder }) => {
  const combined = useCombinedEntries(open.view);
  const mailboxes = useMailboxEntries(open);
  const secure = useSecureEntries();
  const categories = useCategoryEntries(open);
  const hits = text.trim()
    ? filterFolders([...combined, ...mailboxes, ...secure, ...categories], text)
    : null;
  return (
    <>
      {/* Immer da, auch leer: Was erst mit seinem Text erscheint, lesen viele Vorleser nicht vor. */}
      <p
        role="status"
        className={hits?.length === 0 ? "m-0 px-2.5 py-3 text-[14px] text-muted" : "sr-only"}
      >
        {hits ? resultText(hits.length, text) : null}
      </p>
      {hits?.length ? (
        <nav aria-label={m.mail_folder_screen()}>
          <ul className="m-0 flex list-none flex-col p-0">
            {hits.map((hit) => (
              <Hit key={`${hit.accountId}/${hit.mailboxId}/${hit.q ?? ""}`} hit={hit} />
            ))}
          </ul>
        </nav>
      ) : null}
    </>
  );
};
