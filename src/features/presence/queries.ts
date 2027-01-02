/**
 * Who of the company can be reached, from Kontext's server (/api/presence): fetched once, then kept
 * current by the live connection (features/live).
 */
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { useMe } from "@/directory/queries";
import {
  currentStatuses,
  type People,
  type Presence,
  presenceOf,
  type StatusMode,
  unavailableAt,
} from "@/lib/presence";
import { readingOffline } from "@/lib/reading-offline";
import { m } from "@/paraglide/messages";

export const PRESENCE_KEY = ["presence"];

const fetchPeople = async (): Promise<People> => {
  const response = await fetch("/api/presence", { credentials: "same-origin" });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as People;
};

/** A part of it changed, as the live connection tells it. */
export const setPeople = (queryClient: QueryClient, part: Partial<People>) =>
  queryClient.setQueryData<People>(PRESENCE_KEY, (people) => people && { ...people, ...part });

const usePeopleData = <T>(select: (people: People) => T): T | undefined =>
  useQuery({ queryKey: PRESENCE_KEY, queryFn: fetchPeople, staleTime: 60_000, select }).data;

/**
 * Someone's presence; null while it is not known, also without a network. Whoever looks is online
 * themselves: the server may hear of this page only after it answered.
 */
export const usePresence = (id: string | null | undefined): Presence | null => {
  const me = useMe();
  const unknown = readingOffline.use() || !id;
  const presence = usePeopleData((people) =>
    presenceOf(id ?? "", { ...people, online: [...people.online, me] }, new Date()),
  );
  return unknown ? null : (presence ?? null);
};

/** Who takes no calls now (Bitte nicht stören, Abwesend). */
export const useUnavailable = (): string[] =>
  usePeopleData(({ statuses }) => unavailableAt(statuses, new Date())) ?? [];

const putStatus = async (status: { mode: StatusMode; until: string | null }) => {
  const response = await fetch("/api/presence/status", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(status),
  });
  if (response.ok) return;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new Error(error ?? String(response.status));
};

/** The own status and how to change it: it shows at once and goes back if the server refuses. */
export const useOwnStatus = () => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const status = usePeopleData(({ statuses }) =>
    currentStatuses(statuses, new Date()).find(({ memberId }) => memberId === me),
  ) ?? { memberId: me, mode: "available" as const, until: null };
  const change = async (mode: StatusMode, until: string | null = null) => {
    const others = (people: People) => people.statuses.filter(({ memberId }) => memberId !== me);
    queryClient.setQueryData<People>(
      PRESENCE_KEY,
      (people) =>
        people && {
          ...people,
          statuses:
            mode === "available"
              ? others(people)
              : [...others(people), { memberId: me, mode, until }],
        },
    );
    try {
      await putStatus({ mode, until });
    } catch (error) {
      void queryClient.invalidateQueries({ queryKey: PRESENCE_KEY });
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
  return { status, change };
};
