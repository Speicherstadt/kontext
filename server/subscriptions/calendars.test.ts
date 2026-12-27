import { describe, expect, it } from "vitest";
import type { StalwartRequest } from "../company/management";
import { createSubscribedCalendars } from "./calendars";

/** A Stalwart that takes every change and keeps what it was asked. */
const recording = () => {
  const asked: [string, Record<string, unknown>, string][] = [];
  const request = (async (calls: [string, Record<string, unknown>, string][]) => {
    asked.push(...calls);
    return calls.map(([method, , id]) => [method, {}, id]);
  }) as unknown as StalwartRequest;
  return { request, asked };
};

describe("createSubscribedCalendars.apply", () => {
  it("clears on an update what the file no longer has (Stalwart keeps what a patch leaves out)", async () => {
    const { request, asked } = recording();
    await createSubscribedCalendars(request).apply("d", "cal", {
      create: [],
      update: [{ id: "7", uid: "u1", event: { title: "Fest", start: "2026-11-05T10:00:00" } }],
      destroy: [],
      written: {},
    });
    const patch = (asked[0]![1].update as Record<string, Record<string, unknown>>)["7"];
    expect(patch).toMatchObject({
      title: "Fest",
      start: "2026-11-05T10:00:00",
      description: null,
      locations: null,
      virtualLocations: null,
      duration: null,
      status: null,
      freeBusyStatus: null,
    });
  });
});

describe("createSubscribedCalendars in pages of 250", () => {
  const event = (n: number) => ({ uid: `u${n}`, event: { title: `Termin ${n}` } });

  it("writes what is new, then what changed, then what is gone", async () => {
    const { request, asked } = recording();
    await createSubscribedCalendars(request).apply("d", "cal", {
      create: Array.from({ length: 251 }, (_, n) => event(n)),
      update: Array.from({ length: 500 }, (_, n) => ({ id: `i${n}`, ...event(n) })),
      destroy: Array.from({ length: 501 }, (_, n) => `x${n}`),
      written: {},
    });
    const sizes = asked.map(([, args]) =>
      (["create", "update", "destroy"] as const).flatMap((key) =>
        args[key] ? [`${key} ${Object.keys(args[key] as object).length}`] : [],
      ),
    );
    expect(sizes).toEqual([
      ["create 250"],
      ["create 1"],
      ["update 250"],
      ["update 250"],
      ["destroy 250"],
      ["destroy 250"],
      ["destroy 1"],
    ]);
    // Die Schlüssel beginnen auf jeder Seite neu; der Termin behält seine uid und bekommt den
    // Kalender.
    expect((asked[1]![1].create as Record<string, unknown>).e0).toEqual({
      "@type": "Event",
      title: "Termin 250",
      uid: "u250",
      calendarIds: { cal: true },
    });
    expect((asked[6]![1].destroy as string[])[0]).toBe("x500");
    expect(asked.every(([, args]) => args.sendSchedulingMessages === false)).toBe(true);
  });

  it("writes the rest when one is refused, then reports the first reason", async () => {
    const asked: string[] = [];
    const request = (async (calls: [string, Record<string, unknown>, string][]) => {
      const args = calls[0]![1];
      const kind = ["create", "update", "destroy"].find((key) => args[key])!;
      asked.push(`${kind} ${Object.keys(args[kind] as object).length}`);
      const refused = {
        create: { notCreated: { e3: { type: "invalidProperties" } } },
        destroy: { notDestroyed: { x: { type: "forbidden" } } },
      }[kind];
      return [["CalendarEvent/set", refused ?? {}, "0"]];
    }) as unknown as StalwartRequest;
    await expect(
      createSubscribedCalendars(request).apply("d", "cal", {
        create: Array.from({ length: 300 }, (_, n) => event(n)),
        update: [{ id: "i", ...event(300) }],
        destroy: ["x"],
        written: {},
      }),
    ).rejects.toThrow("invalidProperties");
    expect(asked).toEqual(["create 250", "create 50", "update 1", "destroy 1"]);
  });

  it("reads the events of a calendar, 250 ids at a time", async () => {
    const got: string[][] = [];
    const request = (async (calls: [[string, { ids?: string[] }, string]]) => {
      const [[method, args, id]] = calls;
      if (method === "CalendarEvent/query") {
        return [[method, { ids: Array.from({ length: 501 }, (_, n) => `i${n}`) }, id]];
      }
      got.push(args.ids!);
      return [[method, { list: args.ids!.map((one) => ({ id: one, uid: `u-${one}` })) }, id]];
    }) as unknown as StalwartRequest;
    const events = await createSubscribedCalendars(request).events("d", "cal");
    expect(got.map((ids) => [ids.length, ids[0]])).toEqual([
      [250, "i0"],
      [250, "i250"],
      [1, "i500"],
    ]);
    expect(events).toHaveLength(501);
    expect(events[500]).toEqual({ id: "i500", uid: "u-i500" });
  });
});

describe("createSubscribedCalendars.parse", () => {
  it("liest ein Feld in anderer Form, als stünde es nicht in der Datei", async () => {
    const entry = { uid: "u1", title: "Fest", start: "2026-11-05T10:00:00" };
    const request = (async () => [
      ["Blob/upload", { created: { b: { id: "blob" } } }, "u"],
      [
        "CalendarEvent/parse",
        { parsed: { blob: [{ ...entry, locations: { a: null }, status: 5, iCalendar: 5 }] } },
        "p",
      ],
    ]) as unknown as StalwartRequest;
    expect(await createSubscribedCalendars(request).parse("d", "")).toEqual([
      { ...entry, locations: {} },
    ]);
  });
});
