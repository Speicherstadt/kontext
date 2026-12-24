import { describe, expect, it } from "vitest";
import { clampListWidth, LIST_MAX, LIST_MIN, listWidthForKey, readListWidth } from "./list-width";

describe("the mail list's width", () => {
  it("stays within its bounds, in whole pixels", () => {
    expect(clampListWidth(100)).toBe(LIST_MIN);
    expect(clampListWidth(5000)).toBe(LIST_MAX);
    expect(clampListWidth(450.4)).toBe(450);
  });

  it("reads what was stored and falls back to the default for anything else", () => {
    expect(readListWidth("450")).toBe(450);
    expect(readListWidth("9999")).toBe(LIST_MAX);
    for (const raw of [null, "", "breit", "-5"]) expect(readListWidth(raw)).toBeNull();
  });

  it("follows the arrow keys, Home and End", () => {
    expect(listWidthForKey("ArrowRight", 400)).toBe(416);
    expect(listWidthForKey("ArrowLeft", 325)).toBe(LIST_MIN);
    expect(listWidthForKey("Home", 400)).toBe(LIST_MIN);
    expect(listWidthForKey("End", 400)).toBe(LIST_MAX);
    expect(listWidthForKey("ArrowDown", 400)).toBeUndefined();
  });
});
