/**
 * Die Sammelordner oben in der Seitenleiste (combined-folders.ts), jeder nur, wenn genug Postfächer
 * beitragen; die offene Liste über alle Postfächer ist markiert.
 */
import { useQueries } from "@tanstack/react-query";
import { usePersonalAccountId } from "@/account/queries";
import { useClient } from "@/auth/auth";
import {
  COMBINED_FOLDERS,
  type CombinedFolder,
  type CombinedSource,
  combinedSources,
  folderCount,
  isListed,
  matchCount,
} from "./combined-folders";
import { FilterLink } from "./mail-sidebar-nav";
import { useAllMailboxes, useMailAccounts } from "./queries";

type Shown = { folder: CombinedFolder; sources: CombinedSource[] };

/**
 * Die Treffer der Einträge, die über eine Bedingung zählen, je Eintrag summiert.
 */
const useMatchCounts = (shown: Shown[]): Record<string, number> => {
  const client = useClient();
  const asked = shown
    .filter(({ folder }) => folder.count === "matches")
    .flatMap(({ folder, sources }) => sources.map((source) => ({ id: folder.id, ...source })));
  const results = useQueries({
    queries: asked.map(({ account, filter }) => matchCount(client, account.id, filter)),
  });
  const total = (id: string) =>
    asked.reduce(
      (sum, source, index) => (source.id === id ? sum + (results[index]?.data ?? 0) : sum),
      0,
    );
  return Object.fromEntries([...new Set(asked.map(({ id }) => id))].map((id) => [id, total(id)]));
};

/** Die Sammelordner, die in der Seitenleiste stehen, mit ihrer Zahl; `active`: der offene. */
export const useListedCombined = (active: string | undefined) => {
  const accounts = useMailAccounts();
  const mailboxes = useAllMailboxes();
  const me = usePersonalAccountId();
  const shown = COMBINED_FOLDERS.map((folder) => ({
    folder,
    sources: combinedSources(folder, accounts, mailboxes, me),
  })).filter(({ folder, sources }) => isListed(folder, sources, active));
  const matches = useMatchCounts(shown);
  return shown.map(({ folder, sources }) => ({
    folder,
    count: folder.count === "matches" ? (matches[folder.id] ?? 0) : folderCount(folder, sources),
  }));
};

export const CombinedFolderLinks = ({ active }: { active: string | undefined }) => {
  const listed = useListedCombined(active);
  if (!listed.length) return null;
  return (
    <div className="flex flex-col">
      {listed.map(({ folder, count }) => (
        <FilterLink
          key={folder.id}
          accountId="all"
          folder={folder}
          count={count}
          active={folder.id === active}
        />
      ))}
    </div>
  );
};
