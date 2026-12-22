import { describe, expect, it } from "vitest";
import { getAvailability } from "./availability";
import type { JmapClient } from "./client";

describe("getAvailability", () => {
  it("asks for sixteen colleagues at a time and keeps each one's busy times", async () => {
    const sizes: number[] = [];
    const client = {
      request: async (calls: [string, { id: string }, string][]) => {
        sizes.push(calls.length);
        return calls.map(([method, { id }, tag]) => [
          method,
          id === "p0"
            ? {}
            : { list: [{ utcStart: "2026-11-09T08:00:00Z", utcEnd: "2026-11-09T09:00:00Z" }] },
          tag,
        ]);
      },
    } as unknown as JmapClient;
    const ids = Array.from({ length: 18 }, (_, i) => `p${i}`);
    const busy = await getAvailability(client, "a", ids, new Date(0), new Date(1));
    expect(sizes).toEqual([16, 2]);
    expect(Object.keys(busy)).toEqual(ids);
    expect(busy.p0).toEqual([]);
    expect(busy.p17).toEqual([
      {
        start: Date.UTC(2026, 10, 9, 8),
        end: Date.UTC(2026, 10, 9, 9),
        status: "confirmed",
      },
    ]);
  });
});
