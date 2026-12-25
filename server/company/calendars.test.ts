import { describe, expect, it } from "vitest";
import { createCalendars } from "./calendars";
import type { StalwartRequest } from "./management";

/** Like Stalwart: at most 16 calls per request (`maxMethodCalls`), else `limit.calls-in`. */
const stalwartLike = (fail?: string) => {
  const requests: number[] = [];
  const request = (async (calls) => {
    if (fail) throw new Error(fail);
    if (calls.length > 16) throw new Error("Stalwart-Verwaltung: 400 (limit.calls-in)");
    requests.push(calls.length);
    return calls.map(([method, , id]) =>
      method === "Calendar/get"
        ? [method, { list: [{ id: "cal", shareWith: null }] }, id]
        : [method, { updated: { cal: null } }, id],
    );
  }) as StalwartRequest;
  return { request, requests };
};

const people = Array.from({ length: 40 }, (_, i) => `p${i}`);

describe("the company's calendars", () => {
  it("splits the calls for a large company into requests Stalwart accepts", async () => {
    const { request, requests } = stalwartLike();
    const calendars = createCalendars(request);
    expect(await calendars.showEveryone(people)).toEqual({ ok: true, value: 40 });
    expect(Math.max(...requests)).toBeLessThanOrEqual(16);
    expect(await calendars.welcome("p39", people)).toMatchObject({ ok: true });
  });

  it("skips a person whose calendars Stalwart does not give, and shows the others", async () => {
    const written: unknown[] = [];
    const calendars = createCalendars((async (calls) =>
      calls.map(([method, args, id]) => {
        if (method === "Calendar/set") written.push(args);
        if (id === "p1") return ["error", { type: "forbidden" }, id];
        return [method, { list: [{ id: `cal-${id}`, shareWith: null }] }, id];
      })) as StalwartRequest);
    expect(await calendars.showEveryone(["p0", "p1", "p2"])).toEqual({ ok: true, value: 2 });
    const busy = expect.objectContaining({ mayReadFreeBusy: true });
    expect(written).toEqual([
      { accountId: "p0", update: { "cal-p0": { "shareWith/p1": busy, "shareWith/p2": busy } } },
      { accountId: "p2", update: { "cal-p2": { "shareWith/p0": busy, "shareWith/p1": busy } } },
    ]);
  });

  it("reports a refusal as an error instead of throwing", async () => {
    const calendars = createCalendars(stalwartLike("Stalwart-Verwaltung: 503").request);
    expect(await calendars.welcome("p1", ["p0", "p1"])).toEqual({
      ok: false,
      error: "Kalender: Stalwart-Verwaltung: 503",
    });
  });

  /** Lehnt die Kalender dieser Personen ab; `asked` nennt je Anfrage die Konten, die geändert werden sollten. */
  const refusing = (refused: string[]) => {
    const asked: string[][] = [];
    const calendars = createCalendars((async (calls) => {
      if (calls[0]?.[0] === "Calendar/set") asked.push(calls.map(([, , id]) => id));
      return calls.map(([method, , id]) => {
        if (method === "Calendar/get")
          return [method, { list: [{ id: "cal", shareWith: null }] }, id];
        return refused.includes(id)
          ? [method, { updated: null, notUpdated: { cal: { type: "forbidden" } } }, id]
          : [method, { updated: { cal: null } }, id];
      });
    }) as StalwartRequest);
    return { calendars, asked };
  };
  const error = "Kalender: Stalwart lehnt die Änderung ab (forbidden).";

  it("stops at the first refusal and says that the calendars before it are written", async () => {
    const { calendars, asked } = refusing(["p20"]);
    expect(await calendars.showEveryone(people)).toEqual({ ok: false, error, partly: true });
    expect(asked.map((ids) => ids[0])).toEqual(["p0", "p16"]);
  });

  it("calls a refusal partial only when another calendar of the request was written", async () => {
    const some = refusing(["p0"]).calendars;
    expect(await some.showEveryone(["p0", "p1"])).toEqual({ ok: false, error, partly: true });
    const none = refusing(["p0", "p1"]).calendars;
    expect(await none.showEveryone(["p0", "p1"])).toEqual({ ok: false, error });
  });
});
