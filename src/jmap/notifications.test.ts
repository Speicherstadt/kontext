import { expect, it } from "vitest";
import type { JmapClient } from "./client";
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
