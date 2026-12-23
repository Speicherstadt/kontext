import { describe, expect, it } from "vitest";
import { displayWidth, drawnWidths, staysAsIs } from "./signature-picture";

describe("the size of a signature's picture", () => {
  it("shows it as wide as the signature says, else at most 240 px", () => {
    expect(displayWidth(1200, 132)).toBe(132);
    expect(displayWidth(1200)).toBe(240);
    expect(displayWidth(90)).toBe(90);
  });

  it("draws it twice as wide first, never wider than it is", () => {
    expect(drawnWidths(1200, 132)).toEqual([264, 198, 132]);
    expect(drawnWidths(200, 132)).toEqual([200, 198, 132]);
    expect(drawnWidths(100, 132)).toEqual([100]);
  });

  it("keeps a small one, a small GIF at any width, but no WebP", () => {
    const small = { type: "image/png", size: 8_000, width: 264 };
    expect(staysAsIs(small, 132)).toBe(true);
    expect(staysAsIs({ ...small, width: 265 }, 132)).toBe(false);
    expect(staysAsIs({ ...small, width: 600, type: "image/gif" }, 132)).toBe(true);
    expect(staysAsIs({ ...small, size: 40_001 }, 132)).toBe(false);
    expect(staysAsIs({ ...small, type: "image/webp" }, 132)).toBe(false);
  });
});
