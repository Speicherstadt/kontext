/** Creating the seed's events on Stalwart, with their invitations. */
import { assertSetOk, type JmapClient } from "../src/jmap/client";
import { DEV_DOMAIN } from "./config";
import { calendarEvent } from "./seed-objects";
import type { SeedEvent } from "./seed-pim";

/**
 * In the screenshot runs (SCREENSHOT_LANG) no mail goes to customers: Stalwart writes to them
 * despite `expectReply: false`, their .test domains bounce, and "Failed to deliver message" would
 * be in the inbox of the pictures. So the event is created, and the colleagues invited, without
 * them; they are added afterwards without scheduling messages.
 */
export const createEvents = async (
  client: JmapClient,
  accountId: string,
  calendarId: string,
  list: SeedEvent[],
) => {
  const quiet = Boolean(process.env.SCREENSHOT_LANG);
  const colleagues = (e: SeedEvent) => ({
    ...e,
    attendees: e.attendees?.filter((address) => address.endsWith(`@${DEV_DOMAIN}`)),
  });
  const create = Object.fromEntries(
    list.map((e) => [e.uid, calendarEvent(quiet ? colleagues(e) : e, calendarId)]),
  );
  const made = await client.call<{ created?: Record<string, { id: string }> }>(
    "CalendarEvent/set",
    { accountId, create, sendSchedulingMessages: true },
  );
  assertSetOk(made, "Termine");
  if (!quiet) return;
  const update = Object.fromEntries(
    list
      .filter((e) => e.attendees?.some((address) => !address.endsWith(`@${DEV_DOMAIN}`)))
      .map((e) => {
        const { organizerCalendarAddress, participants } = calendarEvent(e, calendarId);
        return [made.created![e.uid]!.id, { organizerCalendarAddress, participants }];
      }),
  );
  assertSetOk(await client.call("CalendarEvent/set", { accountId, update }), "Kunden in Terminen");
};
