import { expect, it, vi } from "vitest";
import { clearedWith, type EventNotice, eventChange } from "@/lib/stalwart-notices";
import type { Invocation, JmapClient } from "./client";
import { dismissNotice, getEventNotices } from "./notifications";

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

const entry = (id: number, type: EventNotice["type"], calendarEventId: string) => ({
  id: String(id),
  created: "2027-01-02T09:00:00Z",
  type,
  changedBy: { name: "Sandra Klein", email: "sandra@weber-haustechnik.test" },
  calendarEventId,
  event: { start: "2027-02-03T09:00:00" },
  eventPatch: null,
});
type Entry = ReturnType<typeof entry>;
type Filter = {
  operator?: "AND" | "NOT";
  conditions?: Filter[];
  type?: string;
  calendarEventIds?: string[];
};

const matches = (n: Entry, f: Filter): boolean =>
  f.operator === "AND"
    ? f.conditions!.every((c) => matches(n, c))
    : f.operator === "NOT"
      ? !f.conditions!.some((c) => matches(n, c))
      : (!f.type || n.type === f.type) &&
        (!f.calendarEventIds || f.calendarEventIds.includes(n.calendarEventId));

/** Stalwart mit diesen Hinweisen: beachtet Filter, Reihenfolge, Grenze und das Wegklicken. */
const stalwart = (entries: Entry[], events: string[]) => {
  const stored = new Map(entries.map((n) => [n.id, n]));
  const answer = ([method, args]: Invocation, ids: string[]): Record<string, unknown> => {
    if (method === "CalendarEventNotification/query")
      return {
        ids: [...stored.values()]
          .filter((n) => matches(n, args.filter as Filter))
          .sort((a, b) => Number(b.id) - Number(a.id))
          .slice((args.position as number) ?? 0)
          .slice(0, args.limit as number)
          .map((n) => n.id),
      };
    if (method === "CalendarEventNotification/get")
      return { list: ((args.ids as string[]) ?? ids).flatMap((id) => stored.get(id) ?? []) };
    if (method === "CalendarEvent/get")
      return {
        list: (args.ids as string[]).filter((id) => events.includes(id)).map((id) => ({ id })),
      };
    for (const id of args.destroy as string[]) stored.delete(id);
    return { destroyed: args.destroy };
  };
  const request = async (calls: Invocation[]) => {
    let ids: string[] = [];
    return calls.map((call) => {
      const result = answer(call, ids);
      if (call[0].endsWith("/query")) ids = result.ids as string[];
      return [call[0], result, call[2]];
    });
  };
  const call = async (method: string, args: Record<string, unknown>) =>
    answer([method, args, "0"], []);
  return { request, call } as unknown as JmapClient;
};

const shown = async (client: JmapClient) =>
  (await getEventNotices(client, "a")).filter((n) => eventChange(n) !== null);

it("eine weggeklickte Absage kommt nicht wieder", async () => {
  // In zwei Kalendern, aus dem ersten entfernt (1), dann gelöscht (2).
  const client = stalwart([entry(1, "destroyed", "e1"), entry(2, "destroyed", "e1")], []);
  const [cancelled, ...others] = await shown(client);
  expect(others).toEqual([]);
  const ids = clearedWith(await getEventNotices(client, "a"), cancelled!.id);
  await dismissNotice(client, "CalendarEventNotification", "a", ids);
  expect((await shown(client)).map(eventChange)).toEqual([]);
});

it("50 umsortierte Termine verdrängen eine Absage nicht", async () => {
  const refiled = Array.from({ length: 50 }, (_, i) => `r${i}`);
  const client = stalwart(
    [
      entry(1, "destroyed", "echt"),
      ...refiled.flatMap((id, i) => [
        entry(10 + 2 * i, "destroyed", id),
        entry(11 + 2 * i, "created", id),
      ]),
    ],
    refiled,
  );
  expect((await shown(client)).map((n) => n.calendarEventId)).toEqual(["echt"]);
});

it("sucht den Wechsel auch hinter vielen neuen Terminen", async () => {
  const added = Array.from({ length: 250 }, (_, i) => entry(10 + i, "created", `n${i}`));
  const client = stalwart([entry(1, "destroyed", "e1"), entry(2, "created", "e1"), ...added], []);
  expect(await shown(client)).toEqual([]);
});

it("meldet einen Termin nicht, der nur aus einem von mehreren Kalendern verschwand", async () => {
  expect(await shown(stalwart([entry(1, "destroyed", "e1")], ["e1"]))).toEqual([]);
});

it("meldet einen umsortierten und dann gelöschten Termin einmal abgesagt", async () => {
  const entries = [
    entry(1, "destroyed", "e1"),
    entry(2, "created", "e1"),
    entry(3, "destroyed", "e1"),
  ];
  expect((await shown(stalwart(entries.slice(0, 2), ["e1"]))).map(eventChange)).toEqual([]);
  expect((await shown(stalwart(entries, []))).map(eventChange)).toEqual(["cancelled"]);
});

it("fragt ohne entfernte Termine nicht nach", async () => {
  const client = stalwart([entry(1, "updated", "e1")], ["e1"]);
  const request = vi.spyOn(client, "request");
  await getEventNotices(client, "a");
  expect(request).toHaveBeenCalledTimes(1);
});
