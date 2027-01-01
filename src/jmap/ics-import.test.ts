import { describe, expect, it } from "vitest";
import type { FileEvent } from "@/lib/ics-import";
import type { JmapClient } from "./client";
import { accountUids, importFileEvents, parseCalendarFile } from "./ics-import";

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

describe("importFileEvents", () => {
  it("adds up the pages of 100; a UID already taken is skipped, not failed", async () => {
    const event = (uid: string): FileEvent => ({
      uid,
      event: { uid },
      title: uid,
      when: { start: "2026-11-02T09:00:00" } as FileEvent["when"],
      repeats: false,
    });
    const refusals: Record<string, object> = {
      "uid-3": { type: "invalidProperties", properties: ["uid"], description: "UID vergeben" },
      "uid-5": { type: "invalidProperties", properties: ["start"], description: "Kein Beginn" },
      "uid-103": { type: "invalidProperties", properties: ["uid"] },
      "uid-104": { type: "forbidden" },
      // Stalwart ab 1.4 (EventRejection::DuplicateUid, crates/jmap/src/calendar_event/error.rs).
      "uid-105": { type: "alreadyExists", existingId: "j", description: "UID exists" },
    };
    const sizes: number[] = [];
    const client = {
      call: async (_method: string, args: { create: Record<string, { uid: string }> }) => {
        const entries = Object.entries(args.create);
        sizes.push(entries.length);
        return {
          created: Object.fromEntries(
            entries.filter(([, { uid }]) => !refusals[uid]).map(([key]) => [key, {}]),
          ),
          notCreated: Object.fromEntries(
            entries.flatMap(([key, { uid }]) => (refusals[uid] ? [[key, refusals[uid]]] : [])),
          ),
        };
      },
    } as unknown as JmapClient;
    const events = Array.from({ length: 150 }, (_, index) => event(`uid-${index}`));
    expect(await importFileEvents(client, "a", "c", events)).toEqual({
      imported: 145,
      skipped: 3,
      failed: ["Kein Beginn", "forbidden"],
    });
    expect(sizes).toEqual([100, 50]);
    expect(await importFileEvents(client, "a", "c", [])).toEqual({
      imported: 0,
      skipped: 0,
      failed: [],
    });
  });
});

describe("parseCalendarFile", () => {
  it("liest ein Feld in anderer Form, als stünde es nicht in der Datei", async () => {
    const entry = { uid: "u", start: "2026-11-02T09:00:00", title: "Aufmaß", color: "red" };
    const client = {
      upload: async () => ({ blobId: "b" }),
      call: async () => ({ parsed: { b: [{ ...entry, duration: 5, keywords: "Baustelle" }] } }),
    } as unknown as JmapClient;
    expect(await parseCalendarFile(client, "a", new Blob())).toEqual([entry]);
  });
});
