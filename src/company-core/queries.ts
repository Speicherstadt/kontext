import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { applySession } from "@/auth/session";
import { getCompany, isCompanyAdmin } from "./api";

/** Das Recht auf die Verwaltung; `undefined`, solange die Antwort fehlt. */
export const useAdminRight = () =>
  useQuery({
    queryKey: ["company", "me"],
    queryFn: isCompanyAdmin,
    staleTime: 5 * 60_000,
    retry: false,
  }).data;

export const useIsCompanyAdmin = () => useAdminRight() ?? false;

export const useCompany = () =>
  useQuery({ queryKey: ["company", "all"], queryFn: getCompany, retry: false });

/**
 * A change in the Firmenverwaltung; afterwards its data and the JMAP session (new shared
 * mailboxes, names) are loaded again. Lädt die Sitzung nicht, bleibt das Ergebnis: Die Änderung steht, und
 * darin kann ein Passwort oder Token stehen, das es nur einmal gibt.
 */
export const useCompanyChange = <T, R>(change: (value: T) => Promise<R>) => {
  const queryClient = useQueryClient();
  const client = useClient();
  return useMutation({
    mutationFn: change,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ["company"] });
      const session = await client.fetchSession().catch(() => null);
      if (session) applySession(queryClient, session);
    },
  });
};
