/**
 * Stalwart's own notifications over JMAP: ShareNotification needs the principals capability,
 * CalendarEventNotification the calendars one (crates/jmap-proto/src/request/method.rs). Neither
 * can be created or changed; destroy dismisses (crates/jmap/src/*_notification/set.rs).
 */
import { eventFields, eventPatchFields } from "@/lib/event-fields";
import { type EventNotice, type ShareNotice, withoutRefilings } from "@/lib/stalwart-notices";
import { assertSetOk, CAPABILITIES, type Invocation, type JmapClient } from "./client";

const USING = {
  ShareNotification: [CAPABILITIES.core, CAPABILITIES.principals],
  CalendarEventNotification: [CAPABILITIES.core, CAPABILITIES.calendars],
};

export type NoticeType = keyof typeof USING;

/** The last 30 days, newest first (crates/jmap/src/share_notification/get.rs). */
export const getShareNotices = async (client: JmapClient, accountId: string) =>
  (
    await client.call<{ list: ShareNotice[] }>(
      "ShareNotification/get",
      { accountId, ids: null },
      USING.ShareNotification,
    )
  ).list;

/**
 * At most this many changed appointments per account, the newest. Mehr, als die Glocke zeigt: Ein
 * Wechsel des Kalenders zählt mit und fällt erst danach weg.
 */
const NEWEST_CHANGES = 200;
/**
 * Zu den entfernten Terminen auch ihre neuen Einträge, je einer vom Anlegen und von jedem Wechsel.
 * Mehr nimmt ein get nicht an (`maxGetResults`).
 */
const REFILINGS = 500;

/** Die Hinweise, auf die `filter` passt, neueste zuerst, und was `also` dazu noch fragt. */
const queryEventNotices = async (
  client: JmapClient,
  accountId: string,
  filter: Record<string, unknown>,
  limit: number,
  also: Invocation[] = [],
) => {
  const [, get, ...rest] = await client.request(
    [
      [
        "CalendarEventNotification/query",
        { accountId, filter, sort: [{ property: "created", isAscending: false }], limit },
        "q",
      ],
      [
        "CalendarEventNotification/get",
        {
          accountId,
          "#ids": { resultOf: "q", name: "CalendarEventNotification/query", path: "/ids" },
          properties: ["created", "changedBy", "type", "calendarEventId", "event", "eventPatch"],
        },
        "g",
      ],
      ...also,
    ],
    USING.CalendarEventNotification,
  );
  const notices = ((get![1].list ?? []) as EventNotice[]).map((notice) => ({
    ...notice,
    event: notice.event && eventFields(notice.event),
    eventPatch: notice.eventPatch && eventPatchFields(notice.eventPatch),
  }));
  return { notices, rest };
};

/**
 * The newest that the person may see and has not dismissed, in the calendar's account, without
 * the new events: the bell leaves those out, so nobody dismisses them, and in a busy shared
 * calendar they pile up for 30 days (`expungeSchedulingInboxAfter`), past the 500 that a get
 * without ids answers (`maxGetResults`, all_ids in crates/jmap-proto/src/method/get.rs). The
 * query sees only the visible ones (crates/jmap/src/calendar_event_notification/query.rs).
 * Nur zu entfernten Terminen fragt es nach, ob sie bloß den Kalender wechselten.
 */
export const getEventNotices = async (
  client: JmapClient,
  accountId: string,
): Promise<EventNotice[]> => {
  const { notices } = await queryEventNotices(
    client,
    accountId,
    { operator: "NOT", conditions: [{ type: "created" }] },
    NEWEST_CHANGES,
  );
  const removed = notices.flatMap((notice) =>
    notice.type === "destroyed" && notice.calendarEventId ? [notice.calendarEventId] : [],
  );
  if (!removed.length) return notices;
  const ids = [...new Set(removed)];
  const { notices: history, rest } = await queryEventNotices(
    client,
    accountId,
    {
      operator: "AND",
      conditions: [
        { calendarEventIds: ids },
        { operator: "NOT", conditions: [{ type: "updated" }] },
      ],
    },
    REFILINGS,
    [["CalendarEvent/get", { accountId, ids, properties: ["id"] }, "e"]],
  );
  const existing = (rest[0]![1].list ?? []) as { id: string }[];
  return withoutRefilings(notices, history, new Set(existing.map((event) => event.id)));
};

export const dismissNotice = async (
  client: JmapClient,
  type: NoticeType,
  accountId: string,
  ids: string[],
): Promise<void> => {
  assertSetOk(
    await client.call(`${type}/set`, { accountId, destroy: ids }, USING[type]),
    "Hinweis",
  );
};
