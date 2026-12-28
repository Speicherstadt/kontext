/** Calendars over JMAP (draft-ietf-jmap-calendars). Repeating events come expanded per instance. */

import { chunk } from "@/lib/chunk";
import { eventFields } from "@/lib/event-fields";
import { type CalendarEvent, toLocal, withAllDayOf, ZONE } from "@/lib/jscalendar";
import { hasStart } from "@/lib/local-time";
import type { DefaultAlerts } from "@/lib/reminders";
import type { Rights, ShareWith } from "@/lib/sharing";
import { assertSetOk, CAPABILITIES, type JmapClient } from "./client";
import { queryPages } from "./query-pages";
import { ofSharedKind } from "./shared-kind";

export * from "./calendar-write";

const USING = [CAPABILITIES.core, CAPABILITIES.calendars];

/**
 * What every event is read with. Stalwart 1.0 refuses recurrenceOverrides together with
 * utcStart/utcEnd (crates/jmap/src/calendar_event/get.rs): the dates of a view take the UTC times,
 * a stored event (the series) its changed dates; eventTimes works with either.
 */
const BASE_PROPERTIES = [
  "calendarIds",
  "uid",
  "sequence",
  "title",
  "description",
  "descriptionContentType",
  "start",
  "timeZone",
  "duration",
  "showWithoutTime",
  "locations",
  "virtualLocations",
  "participants",
  "links",
  "organizerCalendarAddress",
  "freeBusyStatus",
  "privacy",
  "status",
  "recurrenceRule",
  "alerts",
  "recurrenceId",
  "baseEventId",
];
const INSTANCE_PROPERTIES = [...BASE_PROPERTIES, "utcStart", "utcEnd"];
/** A stored event as the invitations and the .ics file write it, with its changed dates. */
const EVENT_PROPERTIES = [...BASE_PROPERTIES, "recurrenceOverrides"];

/**
 * The longest span one expanded query may cover, a day below Stalwart's maxExpandedQueryDuration
 * (P52W1D, 365 days; crates/jmap/src/calendar_event/query.rs refuses more since 1.0).
 */
const MAX_EXPAND_MS = 364 * 86_400_000;

/** `after` … `before` in consecutive spans of at most `max` milliseconds. Pure. */
export const expandSpans = (after: Date, before: Date, max = MAX_EXPAND_MS): [Date, Date][] => {
  const from = after.getTime();
  const to = before.getTime();
  // Keine Spanne, wenn `before` nicht nach `after` liegt (auch bei ungültigem Datum, NaN).
  const count = to > from ? Math.ceil((to - from) / max) : 0;
  return Array.from({ length: count }, (_, index): [Date, Date] => {
    const start = from + index * max;
    return [new Date(start), new Date(Math.min(start + max, to))];
  });
};

export type Calendar = {
  id: string;
  name: string;
  /** Per user: everyone picks their own colour and whether it is shown. */
  color: string | null;
  isDefault: boolean;
  isVisible: boolean;
  /**
   * Whether its events count as busy when colleagues plan a meeting: "all", only those the user
   * attends, or "none" (draft-ietf-jmap-calendars). Stalwart keeps it per user.
   */
  includeInAvailability?: "all" | "attending" | "none";
  /** Only the owner sees whom it is shared with. */
  shareWith?: ShareWith | null;
  myRights?: Rights;
} & DefaultAlerts;

export const listCalendars = (client: JmapClient, accountId: string): Promise<Calendar[]> =>
  ofSharedKind(
    client
      .call<{ list: Calendar[] }>("Calendar/get", { accountId }, USING)
      .then(({ list }) => list),
  );

export const createCalendar = async (
  client: JmapClient,
  accountId: string,
  calendar: { name: string; color?: string },
): Promise<string> => {
  const result = await client.call<{ created?: Record<string, { id: string }> }>(
    "Calendar/set",
    { accountId, create: { c: calendar } },
    USING,
  );
  assertSetOk(result, "Kalender");
  return result.created!.c!.id;
};

/**
 * Name, colour, whether it is shown (per person, also on a colleague's calendar shared to read;
 * Stalwart 1.0), `shareWith`, whether it counts for free and busy times, or its default alerts.
 */
export const updateCalendar = async (
  client: JmapClient,
  accountId: string,
  id: string,
  patch: Partial<
    Pick<
      Calendar,
      | "name"
      | "color"
      | "isVisible"
      | "shareWith"
      | "includeInAvailability"
      | "defaultAlertsWithTime"
      | "defaultAlertsWithoutTime"
    >
  >,
): Promise<void> => {
  assertSetOk(
    await client.call("Calendar/set", { accountId, update: { [id]: patch } }, USING),
    "Kalender",
  );
};

/** Deletes the calendar together with its events. */
export const deleteCalendar = async (
  client: JmapClient,
  accountId: string,
  id: string,
): Promise<void> => {
  assertSetOk(
    await client.call(
      "Calendar/set",
      { accountId, destroy: [id], onDestroyRemoveEvents: true },
      USING,
    ),
    "Kalender",
  );
};

/**
 * Works around Stalwart 0.16.27: once a date of a series is changed, get on the series' id returns
 * that override's properties as the series' (crates/jmap/src/calendar_event/get.rs,
 * `into_jscalendar_with_opt(... .return_first(true))` picks the first component). A
 * recurrenceOverridesAfter/Before window no override falls into (draft-ietf-jmap-calendars
 * CalendarEvent/get) drops the overrides first (same file, `override_range`), so the series'
 * own values come back.
 */
const WITHOUT_OVERRIDES = {
  recurrenceOverridesAfter: "9999-12-30T00:00:00Z",
  recurrenceOverridesBefore: "9999-12-31T00:00:00Z",
};

/**
 * At most `maxObjectsInGet` (500) per call, one call after the other. Like the query, get takes
 * the app's zone: Stalwart resolves floating times (all-day events) and the instances in it, and
 * in UTC without it (crates/jmap/src/calendar_event/get.rs, `default_tz`). Alle Ansichten lesen
 * hierüber: Ein Feld in anderer Form fehlt (event-fields.ts).
 */
const getEvents = async (
  client: JmapClient,
  accountId: string,
  ids: string[],
  properties: string[],
  extra: Record<string, unknown> = {},
): Promise<CalendarEvent[]> => {
  const events: CalendarEvent[] = [];
  for (const page of chunk(ids, 500)) {
    const { list } = await client.call<{ list: CalendarEvent[] }>(
      "CalendarEvent/get",
      { accountId, ids: page, properties, timeZone: ZONE, ...extra },
      USING,
    );
    events.push(...list.map(eventFields));
  }
  return events;
};

/**
 * Die Einträge mit einem Beginn: Ein Kalender kann über CalDAV auch andere halten (Aufgaben und
 * Notizen ohne DTSTART), und Stalwart gibt sie bei jeder Abfrage mit heraus.
 */
const getDatedEvents = async (...args: Parameters<typeof getEvents>): Promise<CalendarEvent[]> =>
  (await getEvents(...args)).filter(hasStart);

/**
 * Events (and instances of repeating events) between two instants, of one calendar or (without
 * `calendarId`) the whole account. Calendars of other accounts are always asked one by one, so
 * the result holds exactly what is in the calendars the user can see.
 *
 * `after` und `before` sind Ortszeit in `timeZone` (draft-ietf-jmap-calendars, CalendarEvent/query).
 * Ein `Z` am Ende überliest Stalwart (crates/jmap/src/calendar_event/query.rs, `local_timestamp`):
 * In UTC geschickt, rückte der Zeitraum um ein bis zwei Stunden vor, und Termine am späten Abend
 * des letzten Tages fehlten.
 */
export const queryEvents = async (
  client: JmapClient,
  accountId: string,
  after: Date,
  before: Date,
  { text, calendarId }: { text?: string; calendarId?: string } = {},
): Promise<CalendarEvent[]> => {
  const ids = new Set<string>();
  for (const [from, to] of expandSpans(after, before)) {
    const answer = await client.call<{ ids: string[] }>(
      "CalendarEvent/query",
      {
        accountId,
        filter: {
          after: toLocal(from),
          before: toLocal(to),
          ...(text ? { text } : {}),
          ...(calendarId ? { inCalendar: calendarId } : {}),
        },
        expandRecurrences: true,
        timeZone: ZONE,
        limit: 5000,
      },
      USING,
    );
    for (const id of answer.ids) ids.add(id);
  }
  const events = await getDatedEvents(client, accountId, [...ids], INSTANCE_PROPERTIES);
  const baseIds = [...new Set(events.flatMap((event) => event.baseEventId ?? []))];
  const bases = await getEvents(
    client,
    accountId,
    baseIds,
    ["showWithoutTime", "timeZone"],
    WITHOUT_OVERRIDES,
  );
  return events.map(withAllDayOf(new Map(bases.map((base) => [base.id, base]))));
};

/** How many stored events one calendar's search returns at most. */
const SEARCH_LIMIT = 50;

/**
 * Stored events of one calendar that mention the words in title, description, location,
 * organizer or attendees (names and addresses), past and future, the latest first. Without
 * expandRecurrences Stalwart searches all time and a series is one hit; `text` covers
 * TEXT_FIELDS and `start` is a supported sort (crates/jmap/src/calendar_event/query.rs).
 */
export const searchEvents = async (
  client: JmapClient,
  accountId: string,
  calendarId: string,
  text: string,
): Promise<CalendarEvent[]> => {
  const { ids } = await client.call<{ ids: string[] }>(
    "CalendarEvent/query",
    {
      accountId,
      filter: { text, inCalendar: calendarId },
      sort: [{ property: "start", isAscending: false }],
      timeZone: ZONE,
      limit: SEARCH_LIMIT,
    },
    USING,
  );
  // utcStart/utcEnd: Stalwart resolves a floating start in the get's timeZone, as in the views
  // (expand_base in crates/groupware/src/calendar/expand.rs); a series gets its first date's.
  return getDatedEvents(client, accountId, ids, INSTANCE_PROPERTIES, WITHOUT_OVERRIDES);
};

/** One stored event, e.g. the series behind an instance (which carries the rule). */
export const getEvent = async (
  client: JmapClient,
  accountId: string,
  id: string,
): Promise<CalendarEvent | null> =>
  (await getDatedEvents(client, accountId, [id], EVENT_PROPERTIES))[0] ?? null;

/**
 * The event as stored, the series for a date of one: its own properties (WITHOUT_OVERRIDES, see
 * there) and its changed dates. What an invitation is made of.
 */
export const getStoredEvent = async (
  client: JmapClient,
  accountId: string,
  id: string,
): Promise<CalendarEvent | null> => {
  const [found] = await getEvents(client, accountId, [id], ["baseEventId"]);
  if (!found) return null;
  const baseId = found.baseEventId ?? id;
  const [own] = await getDatedEvents(
    client,
    accountId,
    [baseId],
    EVENT_PROPERTIES,
    WITHOUT_OVERRIDES,
  );
  if (!own) return null;
  const [dates] = await getEvents(client, accountId, [baseId], ["recurrenceOverrides"]);
  return { ...own, id: baseId, recurrenceOverrides: dates?.recurrenceOverrides ?? null };
};

/** How many ids one query of a whole calendar returns at a time. */
const EXPORT_PAGE = 1000;

/**
 * Every stored event of one calendar, each series once with its changed dates, as
 * `getStoredEvent` reads one: what the .ics export is made of. Without expandRecurrences the
 * query covers all time.
 */
export const getCalendarEvents = async (
  client: JmapClient,
  accountId: string,
  calendarId: string,
): Promise<CalendarEvent[]> => {
  const pages = await queryPages(EXPORT_PAGE, (position) =>
    client.call<{ ids: string[] }>(
      "CalendarEvent/query",
      { accountId, filter: { inCalendar: calendarId }, position, limit: EXPORT_PAGE },
      USING,
    ),
  );
  const ids = pages.flatMap((page) => page.ids);
  const own = await getDatedEvents(client, accountId, ids, EVENT_PROPERTIES, WITHOUT_OVERRIDES);
  const dates = await getEvents(client, accountId, ids, ["recurrenceOverrides"]);
  const overrides = new Map(dates.map((event) => [event.id, event.recurrenceOverrides ?? null]));
  return own.map((event) => ({ ...event, recurrenceOverrides: overrides.get(event.id) ?? null }));
};
