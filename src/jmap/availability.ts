/**
 * Colleagues' busy times: `Principal/getAvailability` (draft-ietf-jmap-calendars, "Principal
 * Availability"). Stalwart answers only from calendars the asking user may read the free/busy of
 * (`mayReadFreeBusy`), without titles, and leaves out events marked free, secret or cancelled
 * (crates/jmap/src/principal/availability.rs). A colleague who shares nothing looks free (an empty
 * list); since 1.3.2 the answer is `forbidden` if they are in no shared mailbox with the user either.
 * Stalwart joins touching and overlapping periods into one; `withoutEvent` (lib/availability.ts)
 * allows for that.
 */

import type { Busy, BusyStatus } from "@/lib/availability";
import { chunk } from "@/lib/chunk";
import { CAPABILITIES, type JmapClient } from "./client";

const USING = [CAPABILITIES.core, CAPABILITIES.principals, CAPABILITIES.availability];

/** Stalwart's `maxCallsInRequest`: one call per colleague, up to this many per request. */
const CALLS_PER_REQUEST = 16;

type BusyPeriod = { utcStart: string; utcEnd: string; busyStatus?: BusyStatus | null };

const utc = (date: Date) => date.toISOString().replace(/\.\d+Z$/, "Z");

/**
 * The busy periods of each principal between two instants, by principal id; null for whoever does
 * not show them.
 */
export const getAvailability = async (
  client: JmapClient,
  accountId: string,
  principalIds: string[],
  from: Date,
  to: Date,
): Promise<Record<string, Busy[] | null>> => {
  const responses: Awaited<ReturnType<JmapClient["request"]>> = [];
  for (const ids of chunk(principalIds, CALLS_PER_REQUEST)) {
    const answered = await client.request(
      ids.map((id) => [
        "Principal/getAvailability",
        { accountId, id, utcStart: utc(from), utcEnd: utc(to) },
        id,
      ]),
      USING,
      ["forbidden"],
    );
    responses.push(...answered);
  }
  return Object.fromEntries(
    responses.map(([name, args, id]) => [
      id,
      name === "error"
        ? null
        : ((args.list as BusyPeriod[]) ?? []).map((period) => ({
            start: Date.parse(period.utcStart),
            end: Date.parse(period.utcEnd),
            status: period.busyStatus ?? "confirmed",
          })),
    ]),
  );
};
