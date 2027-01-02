import { describe, expect, it } from "vitest";
import { presenceText, statusChoices, untilLabel } from "./presence";

// Sunday 25 October 2026, 10:00 in Berlin; the clocks went back that night (UTC+1).
const now = new Date("2026-10-25T09:00:00.000Z");

describe("untilLabel", () => {
  it("names the time today and the day too for later", () => {
    expect(untilLabel("2026-10-25T13:30:00.000Z", now)).toBe("14:30");
    expect(untilLabel("2026-10-26T07:00:00.000Z", now)).toMatch(/^Mo\.?, 26\. Okt\.?, 08:00$/);
  });
});

describe("presenceText", () => {
  it("says until when someone is away", () => {
    const until = "2026-10-25T13:30:00.000Z";
    expect(presenceText({ kind: "away", until }, now)).toBe("Abwesend bis 14:30");
    expect(presenceText({ kind: "away", until: null }, now)).toBe("Abwesend");
    expect(presenceText({ kind: "offline" }, now)).toBe("Offline");
  });
});

describe("statusChoices", () => {
  it("counts from now, ends tomorrow at eight in the company's time, or stays open", () => {
    expect(statusChoices(now).map(({ until }) => until?.toISOString() ?? null)).toEqual([
      "2026-10-25T09:30:00.000Z",
      "2026-10-25T10:00:00.000Z",
      "2026-10-25T13:00:00.000Z",
      "2026-10-26T07:00:00.000Z",
      null,
    ]);
  });
});
