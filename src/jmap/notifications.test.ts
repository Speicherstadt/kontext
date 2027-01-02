import { describe, expect, it } from "vitest";
import { eventChange } from "@/lib/stalwart-notices";
import type { Invocation, JmapClient } from "./client";
import { getEventNotices } from "./notifications";

it("liest in geänderten Terminen ein Feld in anderer Form, als fehlte es", async () => {
  const notice = { id: "n", type: "updated", changedBy: { name: "Sandra Klein" } };
  const start = "2026-11-10T09:00:00";
  const list = [
    { ...notice, event: { start, title: 5 }, eventPatch: { title: { a: 1 }, duration: "PT2H" } },
    { ...notice, event: null, eventPatch: null },
  ];
  const client = {
    request: async () => [
      ["CalendarEventNotification/query", {}, "q"],
      ["CalendarEventNotification/get", { list }, "g"],
    ],
  } as unknown as JmapClient;
  expect(await getEventNotices(client, "a")).toEqual([
    { ...notice, event: { start }, eventPatch: { duration: "PT2H" } },
    { ...notice, event: null, eventPatch: null },
  ]);
});

it("nennt auch die zweite Änderung an einem Termin einer Serie", async () => {
  const title = "recurrenceOverrides/2026-11-10T09:00:00/title";
  const notice = {
    id: "n",
    type: "updated",
    changedBy: { name: "Sandra Klein", email: "sandra@weber-haustechnik.test" },
    event: { start: "2026-11-03T09:00:00" },
    eventPatch: { [title]: "Aufmaß im Hof", sequence: 2 },
  };
  const client = {
    request: async () => [
      ["CalendarEventNotification/query", {}, "q"],
      ["CalendarEventNotification/get", { list: [notice] }, "g"],
    ],
  } as unknown as JmapClient;
  expect((await getEventNotices(client, "a")).map(eventChange)).toEqual(["changed"]);
});

describe("entfernte Termine", () => {
  const sandra = { name: "Sandra Klein", email: "sandra@weber-haustechnik.test" };
  const entry = (id: string, type: string) => ({
    id,
    type,
    changedBy: sandra,
    calendarEventId: "e1",
    event: { start: "2026-11-03T09:00:00" },
    eventPatch: null,
  });

  /** Stalwart mit diesen Hinweisen, neueste zuerst, und den Terminen, die es noch gibt. */
  const stalwart = (stored: ReturnType<typeof entry>[], events: string[]) => {
    const requests: Invocation[][] = [];
    const request = async (calls: Invocation[]) => {
      requests.push(calls);
      const filter = JSON.stringify(calls[0]![1].filter);
      const left = filter.includes('"created"') ? "created" : "updated";
      return calls.map(([method, args, id]) => {
        if (method === "CalendarEventNotification/get")
          return [method, { list: stored.filter((n) => n.type !== left) }, id];
        const ids = (args.ids ?? []) as string[];
        return [
          method,
          { list: events.filter((e) => ids.includes(e)).map((e) => ({ id: e })) },
          id,
        ];
      });
    };
    return { client: { request } as unknown as JmapClient, requests };
  };

  const changes = async (client: JmapClient) =>
    (await getEventNotices(client, "a")).map(eventChange);

  it("meldet einen Termin nicht, der nur in einen anderen Kalender kam", async () => {
    const moved = [entry("2", "created"), entry("1", "destroyed")];
    expect(await changes(stalwart(moved, ["e1"]).client)).toEqual([null]);
  });

  it("meldet ihn abgesagt, sobald es ihn nicht mehr gibt", async () => {
    const deleted = [entry("3", "destroyed"), entry("2", "created"), entry("1", "destroyed")];
    expect(await changes(stalwart(deleted, []).client)).toEqual(["cancelled", null]);
  });

  it("fragt ohne entfernte Termine nicht nach", async () => {
    const { client, requests } = stalwart([entry("1", "updated")], ["e1"]);
    await getEventNotices(client, "a");
    expect(requests).toHaveLength(1);
  });
});
