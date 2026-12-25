/**
 * The categories of every mail account the person can open (/api/categories, Kontext's server)
 * and changing those of one account. Setting one on a mail is a keyword (mail/queries.ts).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Category, CategoryChanges } from "@/lib/categories";
import { applyCategoryChanges } from "../../../server/categories/changes";

const KEY = ["categories"];

const send = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/api/categories${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? String(response.status));
  return result;
};

/** By account id; a colleague's change comes over the live connection (live/use-live.ts). */
export const useCategoryMap = (): Record<string, Category[]> =>
  useQuery({
    queryKey: KEY,
    queryFn: () => send<Record<string, Category[]>>("GET", ""),
    staleTime: 60_000,
  }).data ?? {};

export const useCategories = (accountId: string | undefined): Category[] =>
  useCategoryMap()[accountId ?? ""] ?? [];

export const useSaveCategories = (accountId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    // While it runs, the live connection leaves the list alone (live/use-live.ts).
    mutationKey: KEY,
    mutationFn: (changes: CategoryChanges) =>
      send<{ ok: true }>("PATCH", `/${encodeURIComponent(accountId)}`, changes),
    onMutate: (changes) =>
      queryClient.setQueryData<Record<string, Category[]>>(KEY, (map) => {
        const current = map?.[accountId] ?? [];
        return { ...map, [accountId]: applyCategoryChanges(current, changes) ?? current };
      }),
    // Not awaited: the saving ends here, so a change heard while this fetch runs is not left out.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  });
};
