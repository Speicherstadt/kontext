// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type People, type PersonStatus, presenceOf, unavailableAt } from "./presence";

const now = new Date("2026-10-25T09:00:00.000Z");
const status = (memberId: string, mode: PersonStatus["mode"], until: string | null = null) => ({
  memberId,
  mode,
  until,
});

describe("unavailableAt", () => {
  it("counts a status that has run out as back, open-ended ones stay", () => {
    const statuses = [
      status("jonas", "dnd"),
      status("anna", "away"),
      status("sandra", "away", "2026-10-25T10:00:00.000Z"),
      status("max", "away", "2026-10-25T08:59:00.000Z"),
      status("petra", "dnd", "2026-10-25T08:59:00.000Z"),
      status("ole", "available"),
    ];
    expect(unavailableAt(statuses, now)).toEqual(["jonas", "anna", "sandra"]);
  });
});

describe("presenceOf", () => {
  const people: People = {
    online: ["jonas", "anna", "max"],
    onMobile: ["jonas", "sandra"],
    onCall: [],
    statuses: [
      status("anna", "dnd"),
      status("petra", "away", "2026-10-25T12:00:00.000Z"),
      status("max", "away", "2026-10-25T08:00:00.000Z"),
    ],
  };
  const of = (id: string, onCall: string[] = []) => presenceOf(id, { ...people, onCall }, now);

  it("tells an open app, a phone with notifications and neither apart", () => {
    expect(of("jonas")).toEqual({ kind: "online" });
    expect(of("sandra")).toEqual({ kind: "mobile" });
    expect(of("ole")).toEqual({ kind: "offline" });
  });

  it("puts what someone chose before what Kontext sees, also with Kontext closed", () => {
    expect(of("anna")).toEqual({ kind: "dnd", until: null });
    expect(of("petra")).toEqual({ kind: "away", until: "2026-10-25T12:00:00.000Z" });
  });

  it("forgets a status that has run out", () => {
    expect(of("max")).toEqual({ kind: "online" });
  });

  it("shows a call before everything else", () => {
    expect(of("anna", ["anna"])).toEqual({ kind: "call" });
  });
});
