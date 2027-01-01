// @vitest-environment node
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createFailureLimit } from "../failures";
import { createPhoneRoutes, type PhoneRouteDeps } from "./routes";

describe("pairing a telephone box", () => {
  it("stops an address that tries too many codes", async () => {
    const pair = vi.fn(async (code: string) => (code === "RIGHT-CODE" ? { token: "t" } : null));
    const app = createPhoneRoutes({
      store: { pair },
      boxFiles: new Hono(),
      upgradeWebSocket: () => async () => new Response(null),
      pairFailures: createFailureLimit(3, 60_000),
    } as unknown as PhoneRouteDeps);
    const tryCode = (code: string, from: string) =>
      app.request("/box/pair", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": from },
        body: JSON.stringify({ code }),
      });
    for (const code of ["AAAA", "BBBB", "CCCC"]) {
      expect((await tryCode(code, "203.0.113.5")).status).toBe(403);
    }
    expect((await tryCode("RIGHT-CODE", "203.0.113.5")).status).toBe(429);
    expect(pair).toHaveBeenCalledTimes(3);
    // Another address still pairs.
    expect((await tryCode("RIGHT-CODE", "198.51.100.7")).status).toBe(200);
  });
});

describe("recording a call", () => {
  const setup = () => {
    const record = vi.fn(async (_callId: string, _me: string, on: boolean) => ({
      id: "call-1",
      recording: on ? "running" : "stopped",
    }));
    const app = createPhoneRoutes({
      service: { record },
      boxFiles: new Hono(),
      upgradeWebSocket: () => async () => new Response(null),
      viewerOf: async () => ({ me: "max", accountIds: ["max"] }),
    } as unknown as PhoneRouteDeps);
    const send = (body?: string) =>
      app.request("/calls/call-1/record", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
    return { record, send };
  };

  it("starts and stops as the app asks, whatever else it sends", async () => {
    const { record, send } = setup();
    expect((await send(JSON.stringify({ on: true }))).status).toBe(200);
    expect((await send(JSON.stringify({ on: false, since: "app" }))).status).toBe(200);
    expect(record.mock.calls).toEqual([
      ["call-1", "max", true],
      ["call-1", "max", false],
    ]);
  });

  it("answers with the call, or says why it cannot record", async () => {
    const { record, send } = setup();
    const started = await send(JSON.stringify({ on: true }));
    expect(await started.json()).toEqual({ call: { id: "call-1", recording: "running" } });
    record.mockResolvedValueOnce("not-allowed" as never);
    const refused = await send(JSON.stringify({ on: true }));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "Keine Berechtigung" });
  });

  it("refuses anything but a clear on or off, and leaves the recording as it is", async () => {
    const { record, send } = setup();
    for (const body of [undefined, "{", "null", "{}", '{"on":"false"}', '{"on":1}']) {
      const refused = await send(body);
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ error: "Ungültig" });
    }
    expect(record).not.toHaveBeenCalled();
  });
});
