/** Die Links für Externe zu einem Kalender (src/jmap/calendar-links.ts) und ob es sie hier gibt. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import {
  type CalendarLink,
  calendarLinksAvailable,
  createCalendarLink,
  deleteCalendarLink,
  isLive,
  listCalendarLinks,
  type NewCalendarLink,
  renewCalendarLink,
} from "@/jmap/calendar-links";
import type { CalendarRef } from "./queries";

export const LINKS_AVAILABLE_KEY = ["calendar-links-available"] as const;

/**
 * Ob „Link für Externe“ zu diesem Kalender angeboten wird: nur dem Besitzer (auch einem Mitglied
 * eines gemeinsamen Postfachs) und nur, wo Stalwart es erlaubt. Das ändert sich selten, darum eine
 * Frage je Konto und Seitenaufruf; der Schlüssel beginnt nicht mit dem Konto, sonst fragte jede
 * Änderung darin neu (use-push.ts).
 */
export const useOffersLinks = ({ accountId, isOwner }: CalendarRef): boolean => {
  const client = useClient();
  const { data } = useQuery({
    queryKey: [...LINKS_AVAILABLE_KEY, accountId],
    queryFn: () => calendarLinksAvailable(client, accountId),
    enabled: isOwner,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  return isOwner && data === true;
};

const linksKey = (accountId: string) => [accountId, "calendar-links"] as const;

/** Die Links eines Kalenders; gefragt wird je Konto, denn Stalwart nennt immer alle. */
const useLinksOf = ({ accountId, calendar }: CalendarRef, enabled = true) => {
  const client = useClient();
  return useQuery({
    queryKey: linksKey(accountId),
    queryFn: () => listCalendarLinks(client, accountId),
    select: (links: CalendarLink[]) => links.filter((link) => link.calendarId === calendar.id),
    // Wann ein Link zuletzt abgerufen wurde, meldet kein Push.
    staleTime: 0,
    enabled,
  });
};

/** Ob jemand von außen den Kalender gerade über einen Link sehen kann. */
export const useIsPublished = (calendar: CalendarRef): boolean => {
  const offered = useOffersLinks(calendar);
  const { data = [] } = useLinksOf(calendar, offered);
  return offered && data.some((link) => isLive(link, new Date()));
};

export const useCalendarLinks = (ref: CalendarRef) => {
  const { accountId, calendar } = ref;
  const client = useClient();
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: linksKey(accountId) });
  return {
    links: useLinksOf(ref),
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
