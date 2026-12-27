/**
 * Die Termine, die für die Zeit ohne Netz auf dem Gerät liegen (#421): je Kalender ein festes
 * Fenster, von gestern bis in zwei Wochen. Ohne Netz kommen die Ansichten daraus.
 */
import { type QueryClient, useQueries, useQueryClient } from "@tanstack/react-query";
import { useClient } from "@/auth/auth";
import { queryEvents } from "@/jmap/calendar";
import { eventFields } from "@/lib/event-fields";
import { addDays, type CalendarEvent, dateKey, eventTimes, fromLocal } from "@/lib/jscalendar";
import { readingOffline } from "@/lib/reading-offline";
import type { CalendarRef } from "./queries";

type Days = { from: string; to: string };

/** Hält das Fenster der Kalender aktuell; aufs Gerät schreibt es src/offline/keeper.ts. */
export const useKeepDeviceEvents = (calendars: CalendarRef[]): void => {
  const client = useClient();
  const reading = readingOffline.use();
  const today = dateKey(new Date());
  const { from, to } = { from: addDays(today, -1), to: addDays(today, 14) };
  useQueries({
    queries: calendars.map(({ accountId, calendar }) => ({
      queryKey: [accountId, "events", calendar.id, "device", from, to],
      queryFn: () =>
        queryEvents(
          client,
          accountId,
          fromLocal(`${from}T00:00:00`),
          fromLocal(`${addDays(to, 1)}T00:00:00`),
          { calendarId: calendar.id },
        ),
      enabled: !reading,
    })),
  });
};

/** Das neueste Fenster eines Kalenders; nach Mitternacht liegt das vom Vortag noch daneben. */
const newestWindow = (queryClient: QueryClient, accountId: string, calendarId: string) =>
  queryClient
    .getQueryCache()
    .findAll({ queryKey: [accountId, "events", calendarId, "device"] })
    .filter(({ state }) => state.data !== undefined)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0];

export type DeviceWindow = Days & { events: CalendarEvent[]; at: number };

export const deviceWindow = (
  queryClient: QueryClient,
  { accountId, calendar }: CalendarRef,
): DeviceWindow | undefined => {
  const query = newestWindow(queryClient, accountId, calendar.id);
  if (!query) return undefined;
  const [from, to] = query.queryKey.slice(-2) as [string, string];
  // Die Kopie kann von einer früheren Version der App stammen; sie wird gelesen wie eine Antwort.
  const events = (query.state.data as CalendarEvent[]).map(eventFields);
  return { from, to, events, at: query.state.dataUpdatedAt };
};

/** Ohne Netz: die Termine eines Kalenders in diesen Tagen, soweit sie auf dem Gerät liegen. */
export const useDeviceEvents = ({ from, to }: Days) => {
  const queryClient = useQueryClient();
  const reading = readingOffline.use();
  return (calendar: CalendarRef): CalendarEvent[] | undefined =>
    reading
      ? deviceWindow(queryClient, calendar)?.events.filter((event) => {
          const { start, end } = eventTimes(event);
          return dateKey(start) <= to && dateKey(end) >= from;
        })
      : undefined;
};
