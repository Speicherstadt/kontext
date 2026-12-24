import { describe, expect, it } from "vitest";
import { fitting } from "./fitting";

const row = { item: 32, gap: 2, count: 10 };

describe("fitting", () => {
  it("shows everything where it fits, to the pixel", () => {
    expect(fitting({ ...row, width: 338, menu: false })).toBe(10);
    expect(fitting({ ...row, width: 372, menu: true })).toBe(10);
  });

  it("keeps a place for the menu that takes the rest", () => {
    expect(fitting({ ...row, width: 337, menu: false })).toBe(8);
    // The list at 400px, one mail picked: "…" used to wrap onto a second line.
    expect(fitting({ ...row, width: 367, menu: true })).toBe(9);
    expect(fitting({ ...row, width: 287, menu: true })).toBe(7);
  });

  it("never goes below nothing", () => {
    expect(fitting({ ...row, width: 0, menu: true })).toBe(0);
  });
});
