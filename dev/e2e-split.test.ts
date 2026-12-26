import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import measured from "../e2e/durations.json";
import { dealOut, lanesOfPart, UNMEASURED } from "../e2e/split";

const specs = readdirSync("e2e").filter((name) => name.endsWith(".spec.ts"));

describe("E2E tests over the lanes of the CI", () => {
  it("runs every file exactly once, however many parts there are", () => {
    for (const parts of [1, 4, 6]) {
      const run = Array.from({ length: parts }, (_, index) => {
        const { total, indexes } = lanesOfPart(`${index + 1}/${parts}`, 2);
        const lanes = dealOut(specs, total, measured);
        return indexes.flatMap((lane) => lanes[lane]!.files);
      }).flat();
      expect(run.sort()).toEqual([...specs].sort());
    }
  });

  it("puts the longest files into different lanes", () => {
    const lanes = dealOut(["a", "b", "c", "d"], 2, { a: 90, b: 80, c: 20, d: 10 });
    expect(lanes.map((lane) => lane.files)).toEqual([
      ["a", "d"],
      ["b", "c"],
    ]);
  });

  it("counts a file without a measurement with an estimate", () => {
    expect(dealOut(["new"], 1, {})[0]!.seconds).toBe(UNMEASURED);
  });

  it("measures only files that exist", () => {
    expect(Object.keys(measured).filter((file) => !specs.includes(file))).toEqual([]);
  });

  it("refuses a part that does not exist", () => {
    for (const part of ["0/4", "5/4", "2", ""]) expect(() => lanesOfPart(part, 2)).toThrow();
  });
});
