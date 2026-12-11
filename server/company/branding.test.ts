import { describe, expect, it } from "vitest";
import { brandingRoutes, createBranding } from "./branding";
import type { Edition } from "./edition";
import type { Invocation } from "./management";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString(
  "base64",
);

/** A Stalwart that keeps the calls and answers the gets; `denied` like a key without the rights. */
const fakeStalwart = ({
  denied = false,
  edition = "enterprise" as Edition,
  refuse = false,
} = {}) => {
  const calls: Invocation[] = [];
  const request = async (methodCalls: Invocation[]): Promise<Invocation[]> => {
    if (denied) throw new Error("forbidden");
    calls.push(...methodCalls);
    return methodCalls.map(([name, , id]): Invocation => {
      if (name === "x:Branding/get")
        return [name, { list: [{ logo: `data:image/png;base64,${PNG}` }] }, id];
      if (refuse && name === "x:Branding/set")
        return [
          name,
          { notUpdated: { singleton: { type: "invalidProperties", description: "Nein" } } },
          id,
        ];
      return [name, {}, id];
    });
  };
  const app = brandingRoutes(createBranding(request), { edition: async () => edition });
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { calls, send };
};

describe("Firmenlogo", () => {
  it("reads the logo from x:Branding (Stalwart 1.2.4), null for Stalwart's own", async () => {
    const { calls, send } = fakeStalwart();
    expect(await (await send("GET", "/")).json()).toEqual({
      known: true,
      logo: `data:image/png;base64,${PNG}`,
    });
    // Only the logo, nothing else of the branding.
    expect(calls).toEqual([["x:Branding/get", { ids: ["singleton"], properties: ["logo"] }, "b"]]);
  });

  it("says so when Kontext's key may not read it", async () => {
    const { send } = fakeStalwart({ denied: true });
    expect((await (await send("GET", "/")).json()).known).toBe(false);
  });

  it("refuses everything without Stalwart Enterprise", async () => {
    for (const edition of ["community", "unknown"] as Edition[]) {
      const { calls, send } = fakeStalwart({ edition });
      expect((await send("GET", "/")).status).toBe(403);
      expect((await send("PUT", "/logo", { logo: null })).status).toBe(403);
      expect(calls).toEqual([]);
    }
  });

  it("stores a checked logo in x:Branding, without a reload: Stalwart forgets its cached brand itself", async () => {
    const { calls, send } = fakeStalwart();
    const response = await send("PUT", "/logo", { logo: `data:image/jpeg;base64,${PNG}` });
    expect(response.status).toBe(200);
    expect(calls[0]).toEqual([
      "x:Branding/set",
      { update: { singleton: { logo: `data:image/png;base64,${PNG}` } } },
      "u",
    ]);
    expect(calls.map(([name]) => name)).toEqual(["x:Branding/set", "x:Branding/get"]);
  });

  it("removes the logo with null and refuses what is no image", async () => {
    const { calls, send } = fakeStalwart();
    expect((await send("PUT", "/logo", { logo: null })).status).toBe(200);
    expect(calls[0]![1]).toEqual({ update: { singleton: { logo: null } } });
    const pdf = Buffer.from("%PDF-1.7").toString("base64");
    const refused = await send("PUT", "/logo", { logo: `data:application/pdf;base64,${pdf}` });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toContain("PNG");
  });

  it("passes on Stalwart's refusal", async () => {
    const { send } = fakeStalwart({ refuse: true });
    const response = await send("PUT", "/logo", { logo: null });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Nein");
  });

  it("has no routes for the calendar templates Stalwart 1.2.4 removed", async () => {
    const { calls, send } = fakeStalwart();
    expect((await send("PUT", "/templates/alarm", { template: "<p></p>" })).status).toBe(404);
    expect(calls).toEqual([]);
  });
});
