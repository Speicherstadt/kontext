/**
 * Die Sammelordner oben in der Seitenleiste (combined-folders.ts), jeder nur, wenn genug Postfächer
 * beitragen; die offene Liste über alle Postfächer ist markiert.
 */
import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { usePersonalAccountId } from "@/account/queries";
import { useClient } from "@/auth/auth";
import { countEmails } from "@/jmap/mail";
import {
  COMBINED_FOLDERS,
  type CombinedFolder,
  type CombinedSource,
  combinedSources,
  folderCount,
} from "./combined-folders";
import { Count, navClass } from "./mail-sidebar-nav";
import { useAllMailboxes, useMailAccounts } from "./queries";

type Shown = { folder: CombinedFolder; sources: CombinedSource[] };

/**
 * Die Treffer der Einträge, die über eine Bedingung zählen, je Eintrag summiert. Der Schlüssel
 * beginnt mit dem Konto: Ein Push für das Konto zählt neu.
 */
const useMatchCounts = (shown: Shown[]): Record<string, number> => {
  const client = useClient();
  const asked = shown
    .filter(({ folder }) => folder.count === "matches")
    .flatMap(({ folder, sources }) => sources.map((source) => ({ id: folder.id, ...source })));
  const results = useQueries({
    queries: asked.map(({ account, filter }) => ({
      queryKey: [account.id, "count", filter],
      queryFn: () => countEmails(client, account.id, filter),
    })),
  });
  const total = (id: string) =>
    asked.reduce(
      (sum, source, index) => (source.id === id ? sum + (results[index]?.data ?? 0) : sum),
      0,
    );
  return Object.fromEntries([...new Set(asked.map(({ id }) => id))].map((id) => [id, total(id)]));
};

export const CombinedFolderLinks = ({ active }: { active: string | undefined }) => {
  const accounts = useMailAccounts();
  const mailboxes = useAllMailboxes();
  const me = usePersonalAccountId();
  const shown = COMBINED_FOLDERS.map((folder) => ({
    folder,
    sources: combinedSources(folder, accounts, mailboxes, me),
  })).filter(({ folder, sources }) => sources.length >= folder.shownFrom);
  const matches = useMatchCounts(shown);
  if (!shown.length) return null;
  return (
    <div className="flex flex-col">
      {shown.map(({ folder, sources }) => (
        <CombinedFolderLink
          key={folder.id}
          folder={folder}
          count={
            folder.count === "matches" ? (matches[folder.id] ?? 0) : folderCount(folder, sources)
          }
          active={folder.id === active}
        />
      ))}
    </div>
  );
};

type LinkProps = { folder: CombinedFolder; count: number; active: boolean };

const CombinedFolderLink = ({ folder, count, active }: LinkProps) => {
  const Icon = folder.icon;
  return (
    <Link
      to="/mail/$accountId/$mailboxId"
      params={{ accountId: "all", mailboxId: folder.id }}
      search={{}}
      aria-current={active ? "page" : undefined}
      className={navClass(active)}
    >
      <Icon size={16} />
      <span>{folder.title()}</span>
      <Count value={count} />
    </Link>
  );
};
