/** Die Links für Externe zu einem Kalender (src/jmap/calendar-links.ts) und ob es sie hier gibt. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import {
  calendarLinksAvailable,
  createCalendarLink,
  deleteCalendarLink,
  listCalendarLinks,
  type NewCalendarLink,
  renewCalendarLink,
} from "@/jmap/calendar-links";
import type { CalendarRef } from "./queries";

/**
 * Ob „Link für Externe“ zu diesem Kalender angeboten wird: nur dem Besitzer (auch einem Mitglied
 * eines gemeinsamen Postfachs) und nur, wo Stalwart es erlaubt. Das ändert sich selten, darum eine
 * Frage je Konto und Seitenaufruf; der Schlüssel beginnt nicht mit dem Konto, sonst fragte jede
 * Änderung darin neu (use-push.ts).
 */
export const useOffersLinks = ({ accountId, isOwner }: CalendarRef): boolean => {
  const client = useClient();
  const { data } = useQuery({
    queryKey: ["calendar-links-available", accountId],
    queryFn: () => calendarLinksAvailable(client, accountId),
    enabled: isOwner,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  return isOwner && data === true;
};

const linksKey = (accountId: string) => [accountId, "calendar-links"] as const;

export const useCalendarLinks = ({ accountId, calendar }: CalendarRef) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: linksKey(accountId) });
  return {
    links: useQuery({
      queryKey: [...linksKey(accountId), calendar.id],
      queryFn: () => listCalendarLinks(client, accountId, calendar.id),
      // Wann ein Link zuletzt abgerufen wurde, meldet kein Push.
      staleTime: 0,
    }),
    create: useMutation({
      mutationFn: (link: Omit<NewCalendarLink, "calendarId">) =>
        createCalendarLink(client, accountId, { ...link, calendarId: calendar.id }),
      onSettled,
    }),
    renew: useMutation({
      mutationFn: (id: string) => renewCalendarLink(client, accountId, id),
      onSettled,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteCalendarLink(client, accountId, id),
      onSettled,
    }),
  };
};
