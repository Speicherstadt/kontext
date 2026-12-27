import { describe, expect, it } from "vitest";
import { eventTimes, toLocal } from "@/lib/jscalendar";
import {
  expandSpans,
  getCalendarEvents,
  getEvent,
  getStoredEvent,
  queryEvents,
  searchEvents,
} from "./calendar";
import type { JmapClient } from "./client";

/**
 * A floating all-day series (weekly from 2028-05-01) whose second date was moved to a time of
 * day, as Stalwart 0.16.27 returns it (checked against a running server).
 */
const instances = [
  {
    id: "i1",
    start: "2028-05-01T00:00:00",
    timeZone: "Europe/Berlin",
    duration: "P1D",
    recurrenceId: "2028-05-01T00:00:00",
    baseEventId: "c",
  },
  {
    id: "i2",
    start: "2028-05-08T00:00:00",
    timeZone: "Europe/Berlin",
    duration: "PT1H",
    showWithoutTime: false,
    baseEventId: "c",
  },
];
const series = { id: "c", start: "2028-05-01T00:00:00", duration: "P1D", showWithoutTime: true };
/** What get on the series' id returns once a date is changed: the changed date's values. */
const overrideAsSeries = {
  id: "c",
  start: "2028-05-08T00:00:00",
  duration: "PT1H",
  showWithoutTime: false,
};

const stalwart = {
  call: async (method: string, args: Record<string, unknown>) => {
    if (method === "CalendarEvent/query") return { ids: ["i1", "i2"] };
    const ids = args.ids as string[];
    if (ids.includes("i1")) return { list: instances };
    return { list: ["recurrenceOverridesAfter" in args ? series : overrideAsSeries] };
  },
} as unknown as JmapClient;

describe("queryEvents", () => {
  it("keeps the other dates of an all-day series all-day when one date has a time", async () => {
    const events = await queryEvents(stalwart, "a", new Date("2028-04-28"), new Date("2028-05-30"));
    const shown = events.map((event) => {
      const { start, end, allDay } = eventTimes(event);
      return [toLocal(start), toLocal(end), allDay];
    });
    expect(shown).toEqual([
      ["2028-05-01T00:00:00", "2028-05-02T00:00:00", true],
      ["2028-05-08T00:00:00", "2028-05-08T01:00:00", false],
    ]);
  });
});

/**
 * Stalwart 1.0.1's checks (crates/jmap/src/calendar_event/get.rs and query.rs): no
 * recurrenceOverrides with utcStart/utcEnd, no expanded query over maxExpandedQueryDuration.
 */
const MAX_EXPAND_MS = 365 * 86_400_000;
const strictStalwart = (onQuery: (after: string, before: string) => string[] = () => ["e"]) => {
  const queries: [string, string][] = [];
  const client = {
    call: async (method: string, args: Record<string, unknown>) => {
      if (method === "CalendarEvent/query") {
        const { after, before } = args.filter as { after: string; before: string };
        if (Date.parse(before) - Date.parse(after) > MAX_EXPAND_MS)
          throw new Error(
            "The time span between 'after' and 'before' exceeds maxExpandedQueryDuration",
          );
        queries.push([after, before]);
        return { ids: onQuery(after, before) };
      }
      const properties = (args.properties as string[] | undefined) ?? [];
      if (
        properties.includes("recurrenceOverrides") &&
        (properties.includes("utcStart") || properties.includes("utcEnd"))
      )
        throw new Error("recurrenceOverrides cannot be requested together with utcStart or utcEnd");
      return {
        list: (args.ids as string[]).map((id) => ({
          id,
          start: "2026-11-02T09:00:00",
          duration: "PT1H",
        })),
      };
    },
  } as unknown as JmapClient;
  return { client, queries };
};

describe("queryEvents against Stalwart 1.0", () => {
  it("asks for the instances without recurrenceOverrides", async () => {
    const { client } = strictStalwart();
    const events = await queryEvents(client, "a", new Date("2026-11-01"), new Date("2026-11-08"));
    expect(events.map((event) => event.id)).toEqual(["e"]);
  });

  it("liest mit, ob ein Termin abgesagt ist", async () => {
    const client = {
      call: async (method: string, args: Record<string, unknown>) =>
        method === "CalendarEvent/query"
          ? { ids: ["x"] }
          : {
              list: (args.ids as string[]).map((id) => ({
                id,
                start: "2026-11-02T09:00:00",
                ...((args.properties as string[]).includes("status")
                  ? { status: "cancelled" }
                  : {}),
              })),
            },
    } as unknown as JmapClient;
    const [event] = await queryEvents(client, "a", new Date("2026-11-01"), new Date("2026-11-08"));
    expect(event?.status).toBe("cancelled");
  });

  it("splits a span longer than maxExpandedQueryDuration and keeps each event once", async () => {
    const { client, queries } = strictStalwart((after) =>
      after.startsWith("2026") ? ["a", "both"] : ["both", "b"],
    );
    const events = await queryEvents(client, "a", new Date("2026-01-01"), new Date("2028-01-01"));
    expect(events.map((event) => event.id)).toEqual(["a", "both", "b"]);
    expect(queries.length).toBeGreaterThan(1);
    expect(queries[0]![0]).toBe("2026-01-01T01:00:00");
    expect(queries.at(-1)![1]).toBe("2028-01-01T01:00:00");
  });

  it("fragt in Ortszeit, sonst fehlen die letzten Stunden des Zeitraums", async () => {
    const { client, queries } = strictStalwart();
    const day = (from: string, to: string) =>
      queryEvents(client, "a", new Date(from), new Date(to));
    await day("2026-12-26T23:00:00Z", "2026-12-27T23:00:00Z");
    await day("2026-06-09T22:00:00Z", "2026-06-10T22:00:00Z");
    expect(queries).toEqual([
      ["2026-12-27T00:00:00", "2026-12-28T00:00:00"],
      ["2026-06-10T00:00:00", "2026-06-11T00:00:00"],
    ]);
  });
});

describe("getEvent and getStoredEvent against Stalwart 1.0", () => {
  it("ask for the series with its recurrenceOverrides, without utcStart and utcEnd", async () => {
    const { client } = strictStalwart();
    expect((await getEvent(client, "a", "s"))?.id).toBe("s");
    expect((await getStoredEvent(client, "a", "s"))?.id).toBe("s");
  });
});

/**
 * A floating appointment (no timeZone) at 23:30, as Stalwart 1.0 returns the stored event: utcStart
 * and utcEnd only when asked for, resolved in the request's timeZone (crates/jmap/src/
 * calendar_event/get.rs, `expand_base(default_tz)` for the base event).
 */
const floatingStalwart = {
  call: async (method: string, args: Record<string, unknown>) => {
    if (method === "CalendarEvent/query") return { ids: ["f"] };
    const utc = (args.properties as string[]).includes("utcStart")
      ? { utcStart: "2026-11-04T22:30:00Z", utcEnd: "2026-11-04T23:30:00Z" }
      : {};
    return {
      list: [{ id: "f", start: "2026-11-04T23:30:00", timeZone: null, duration: "PT1H", ...utc }],
    };
  },
} as unknown as JmapClient;

describe("searchEvents", () => {
  it("gives a floating appointment its local time, as the views show it", async () => {
    const [hit] = await searchEvents(floatingStalwart, "a", "c", "wartung");
    expect(toLocal(eventTimes(hit!).start)).toBe("2026-11-04T23:30:00");
  });
});

describe("getCalendarEvents", () => {
  it("reads each event's status, which the .ics file keeps", async () => {
    // Stalwart keeps an invitation called off as cancelled (scheduling/inbound.rs).
    const client = {
      call: async (method: string, args: Record<string, unknown>) => {
        if (method === "CalendarEvent/query") return { ids: ["x"] };
        const properties = args.properties as string[];
        return {
          list: [
            {
              id: "x",
              start: "2026-11-20T15:00:00",
              ...(properties.includes("status") ? { status: "cancelled" } : {}),
            },
          ],
        };
      },
    } as unknown as JmapClient;
    const [event] = await getCalendarEvents(client, "a", "c");
    expect(event).toMatchObject({ id: "x", status: "cancelled" });
  });

  it("reads a calendar of more than one page of ids, a page of 1000 after the other", async () => {
    const all = Array.from({ length: 1001 }, (_, index) => `e${index}`);
    const positions: number[] = [];
    const client = {
      call: async (method: string, args: Record<string, unknown>) => {
        if (method === "CalendarEvent/query") {
          const position = args.position as number;
          positions.push(position);
          return { ids: all.slice(position, position + (args.limit as number)) };
        }
        const start = "2028-05-01T10:00:00";
        return { list: (args.ids as string[]).map((id) => ({ id, start })) };
      },
    } as unknown as JmapClient;
    const events = await getCalendarEvents(client, "a", "c");
    expect(positions).toEqual([0, 1000]);
    expect(events.map((event) => event.id)).toEqual(all);
  });
});

describe("expandSpans", () => {
  const day = 86_400_000;
  const at = (ms: number) => new Date(Date.UTC(2026, 0, 1) + ms);

  it("cuts a range into spans of at most `max`, the last one shorter", () => {
    expect(expandSpans(at(0), at(2.5 * day), day)).toEqual([
      [at(0), at(day)],
      [at(day), at(2 * day)],
      [at(2 * day), at(2.5 * day)],
    ]);
  });

  it("gives one span for a range that fits and none for an empty one", () => {
    expect(expandSpans(at(0), at(day), day)).toEqual([[at(0), at(day)]]);
    expect(expandSpans(at(day), at(day), day)).toEqual([]);
    expect(expandSpans(at(day), at(0), day)).toEqual([]);
  });
});

describe("entries without a start", () => {
  // Ein Kalender kann auch Einträge ohne Beginn halten, etwa Aufgaben aus anderen Programmen.
  const entries = [
    { id: "e", title: "Aufmaß", start: "2028-05-02T10:00:00", timeZone: "Europe/Berlin" },
    { id: "t", "@type": "Task", title: "Material bestellen" },
  ];
  const holding = {
    call: async (method: string, args: { ids?: string[] }) =>
      method === "CalendarEvent/query"
        ? { ids: ["e", "t"] }
        : { list: entries.filter(({ id }) => args.ids!.includes(id)) },
  } as unknown as JmapClient;
  const idsOf = (events: { id: string }[]) => events.map(({ id }) => id);

  it("are no appointment in the views, the search and the export", async () => {
    const [from, to] = [new Date("2028-05-01"), new Date("2028-05-05")];
    expect(idsOf(await queryEvents(holding, "a", from, to))).toEqual(["e"]);
    expect(idsOf(await searchEvents(holding, "a", "c", "a"))).toEqual(["e"]);
    expect(idsOf(await getCalendarEvents(holding, "a", "c"))).toEqual(["e"]);
  });

  it("are not read as the series behind a date", async () => {
    expect(await getEvent(holding, "a", "t")).toBeNull();
    expect(await getEvent(holding, "a", "e")).toMatchObject({ id: "e" });
  });

  it("are no stored event of an invitation", async () => {
    expect(await getStoredEvent(holding, "a", "t")).toBeNull();
    expect(await getStoredEvent(holding, "a", "e")).toMatchObject({ id: "e" });
  });
});

/** Ein Stalwart mit einem Termin, wie ihn ein anderes Programm geschrieben hat. */
const holding = (stored: Record<string, unknown>) =>
  ({
    call: async (method: string, args: Record<string, unknown>) =>
      method === "CalendarEvent/query"
        ? { ids: ["e"] }
        : {
            list: [
              Object.fromEntries(
                Object.entries({ id: "e", start: "2026-11-02T09:00:00", ...stored }).filter(
                  ([key]) => key === "id" || (args.properties as string[]).includes(key),
                ),
              ),
            ],
          },
  }) as unknown as JmapClient;

describe("Felder in anderer Form", () => {
  const span = [new Date("2026-11-01"), new Date("2026-11-08")] as const;

  it("gelten in den Ansichten als nicht angegeben", async () => {
    const client = holding({
      title: { a: 1 },
      description: 5,
      duration: 5,
      timeZone: "Europe/Berlin",
      locations: { a: null, b: { name: "Halle 2" } },
      participants: { a: { calendarAddress: 5, name: "Petra" }, b: 7 },
    });
    expect(await queryEvents(client, "a", ...span)).toEqual([
      {
        id: "e",
        start: "2026-11-02T09:00:00",
        timeZone: "Europe/Berlin",
        locations: { b: { name: "Halle 2" } },
        participants: { a: { name: "Petra" } },
      },
    ]);
  });

  it("gelten in Suche, Serie und Export als nicht angegeben", async () => {
    const client = holding({
      status: 5,
      recurrenceRule: { frequency: "weekly", until: "bald", byDay: [5, { day: "mo" }] },
      recurrenceOverrides: {
        "2026-11-09T09:00:00": { title: 5, "locations/b/name": "Hof", "locations/a": null },
        bald: { title: "Aufmaß" },
      },
    });
    const own = {
      id: "e",
      start: "2026-11-02T09:00:00",
      recurrenceRule: { frequency: "weekly", byDay: [{ day: "mo" }] },
    };
    const recurrenceOverrides = {
      "2026-11-09T09:00:00": { "locations/b/name": "Hof", "locations/a": null },
    };
    expect(await searchEvents(client, "a", "c", "Aufmaß")).toEqual([own]);
    expect(await getEvent(client, "a", "e")).toEqual({ ...own, recurrenceOverrides });
    expect(await getStoredEvent(client, "a", "e")).toEqual({ ...own, recurrenceOverrides });
    expect(await getCalendarEvents(client, "a", "c")).toEqual([{ ...own, recurrenceOverrides }]);
  });
});
