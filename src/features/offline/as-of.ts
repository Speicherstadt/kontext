/**
 * Von wann ist, was ohne Netz zu sehen ist: der älteste Stand unter den gezeigten Mails, Terminen
 * oder Kontakten. Die anderen Bereiche liegen nicht auf dem Gerät und haben keinen.
 */
import type { Query, QueryClient } from "@tanstack/react-query";

/** Eine geladene Liste oder Mail, die gerade eine Ansicht zeigt. */
const isShown = (query: Query, area: string): boolean =>
  query.queryKey[1] === area && query.state.data !== undefined && query.isActive();

/** Je Kalender nur das neueste Fenster (calendar/device-events.ts). */
const eventTimesOf = (queries: Query[]): number[] => {
  const windows = queries.filter(
    ({ queryKey, state }) =>
      queryKey[1] === "events" && queryKey[3] === "device" && state.data !== undefined,
  );
  const newest = windows.reduce((found, { queryKey, state }) => {
    const calendar = JSON.stringify([queryKey[0], queryKey[2]]);
    return found.set(calendar, Math.max(found.get(calendar) ?? 0, state.dataUpdatedAt));
  }, new Map<string, number>());
  return [...newest.values()];
};

const timesOf = (queries: Query[], pathname: string): number[] => {
  const shown = (area: string) =>
    queries.filter((query) => isShown(query, area)).map(({ state }) => state.dataUpdatedAt);
  if (pathname.startsWith("/mail")) return [...shown("emails"), ...shown("email")];
  if (pathname.startsWith("/calendar")) return eventTimesOf(queries);
  if (pathname.startsWith("/contacts")) return shown("contacts");
  return [];
};

export const asOf = (queryClient: QueryClient, pathname: string): number | null => {
  const times = timesOf(queryClient.getQueryCache().getAll(), pathname);
  return times.length ? Math.min(...times) : null;
};
