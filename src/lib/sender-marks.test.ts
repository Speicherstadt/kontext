import { describe, expect, it } from "vitest";
import { symbolsInList } from "./sender-marks";

describe("symbolsInList", () => {
  it("zeigt „Extern“ immer nur als Symbol, eine einzelne Marke daneben mit Text", () => {
    expect(symbolsInList(["external"])).toEqual(new Set(["external"]));
    expect(symbolsInList(["external", "firstContact"])).toEqual(new Set(["external"]));
  });

  it("lässt von zwei neutralen nur der ersten ihren Text", () => {
    expect(symbolsInList(["external", "earlierSpam", "firstContact"])).toEqual(
      new Set(["external", "firstContact"]),
    );
  });

  it("kürzt neben einer Warnung die neutralen Marken, nie die Warnung", () => {
    expect(symbolsInList(["warning"])).toEqual(new Set());
    expect(symbolsInList(["warning", "firstContact"])).toEqual(new Set(["firstContact"]));
    expect(symbolsInList(["warning", "earlierSpam", "firstContact"])).toEqual(
      new Set(["earlierSpam", "firstContact"]),
    );
  });
});
