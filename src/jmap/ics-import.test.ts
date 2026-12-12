import { describe, expect, it } from "vitest";
import type { JmapClient } from "./client";
import { accountUids } from "./ics-import";

describe("accountUids", () => {
  it("reads the UIDs of every event, 500 at a time, and skips events without one", async () => {
    const events = Array.from({ length: 1001 }, (_, index) => ({
      id: `e${index}`,
      ...(index === 7 ? {} : { uid: `uid-${index}` }),
    }));
    const positions: number[] = [];
    const client = {
      request: async (calls: [string, { position: number; limit: number }, string][]) => {
        const [, query] = calls[0]!;
        positions.push(query.position);
        const page = events.slice(query.position, query.position + query.limit);
        return [
          ["CalendarEvent/query", { ids: page.map((event) => event.id) }, "q"],
          ["CalendarEvent/get", { list: page }, "g"],
        ];
      },
    } as unknown as JmapClient;
    const uids = await accountUids(client, "a");
    expect(positions).toEqual([0, 500, 1000]);
    expect(uids.size).toBe(1000);
    expect(uids.has("uid-7")).toBe(false);
    expect([...uids].slice(0, 2)).toEqual(["uid-0", "uid-1"]);
    expect(uids.has("uid-1000")).toBe(true);
  });
});
