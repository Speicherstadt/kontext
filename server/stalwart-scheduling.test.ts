// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Invocation } from "./company/management";
import { bookingAndPollsPlan, ensureBookingAndPollsOff } from "./stalwart-scheduling";

const RELOAD: Invocation = ["x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }, "1"];

describe("Stalwart's booking pages and polls", () => {
  it("are turned off when on, as Stalwart 1.3 ships them, and the settings reloaded", () => {
    const plan = bookingAndPollsPlan({ bookingEnable: true, pollEnable: true });
    expect(plan.calls).toEqual([
      [
        "x:CalendarScheduling/set",
        { update: { singleton: { bookingEnable: false, pollEnable: false } } },
        "0",
      ],
      RELOAD,
    ]);
  });

  it("change only the switch still on, nothing else", () => {
    const [[, args]] = bookingAndPollsPlan({ bookingEnable: false, pollEnable: true }).calls as [
      Invocation,
    ];
    expect(args).toEqual({ update: { singleton: { pollEnable: false } } });
  });

  it("change nothing when off or unknown (before Stalwart 1.3)", () => {
    expect(bookingAndPollsPlan({ bookingEnable: false, pollEnable: false }).calls).toEqual([]);
    expect(bookingAndPollsPlan({}).calls).toEqual([]);
  });

  it("are read from x:CalendarScheduling and switched off there", async () => {
    const sent: Invocation[][] = [];
    const request = async (calls: Invocation[]): Promise<Invocation[]> => {
      sent.push(calls);
      const [[method]] = calls as [Invocation];
      return method === "x:CalendarScheduling/get"
        ? [[method, { list: [{ id: "singleton", bookingEnable: true, pollEnable: true }] }, "0"]]
        : calls.map(([name, , id]) => [name, { updated: { singleton: null } }, id] as Invocation);
    };
    const result = await ensureBookingAndPollsOff(request);
    expect(result.ok).toBe(true);
    expect(sent[0]).toEqual([
      [
        "x:CalendarScheduling/get",
        { ids: ["singleton"], properties: ["bookingEnable", "pollEnable"] },
        "0",
      ],
    ]);
    expect(sent[1]?.[0]?.[0]).toBe("x:CalendarScheduling/set");
  });
});
