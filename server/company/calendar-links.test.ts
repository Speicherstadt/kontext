// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createCalendarLinks } from "./calendar-links";
import type { Invocation } from "./management";

/** Antwortet wie Stalwart auf genau eine Einstellung. */
const stalwart = (settings: Record<string, unknown>) => {
  const calls: Invocation[] = [];
  const request = async (methodCalls: Invocation[]): Promise<Invocation[]> => {
    calls.push(...methodCalls);
    return methodCalls.map(([name, , id]) => [
      name,
      name.endsWith("/get") ? { list: [settings] } : { updated: { singleton: null } },
      id,
    ]);
  };
  return { links: createCalendarLinks(request), calls };
};

describe("createCalendarLinks", () => {
  it("liest publishEnable", async () => {
    expect(await stalwart({ publishEnable: true }).links.read()).toEqual({
      known: true,
      enabled: true,
    });
    expect(await stalwart({ publishEnable: false }).links.read()).toEqual({
      known: true,
      enabled: false,
    });
  });

  it("meldet known: false vor Stalwart 1.4.0, das publishEnable nicht kennt", async () => {
    expect(await stalwart({ id: "singleton" }).links.read()).toEqual({
      known: false,
      enabled: false,
    });
  });

  it("schaltet x:Calendar.publishEnable ab und lädt die Einstellungen neu", async () => {
    const { links, calls } = stalwart({});
    expect(await links.setEnabled(false)).toEqual({ ok: true, value: null });
    expect(calls.map(([name, args]) => [name, args])).toEqual([
      ["x:Calendar/set", { update: { singleton: { publishEnable: false } } }],
      ["x:Action/set", { create: { r: { "@type": "ReloadSettings" } } }],
    ]);
  });
});
