import { describe, expect, it } from "vitest";
import { displayWidth, drawnWidths, shownWidth, staysAsIs } from "./signature-picture";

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

  it("reads the width an HTML signature gives it, in pixels (96 per inch, CSS Values 4, 6.2)", () => {
    const width = (attributes: string) => {
      const div = document.createElement("div");
      div.innerHTML = `<img ${attributes}>`;
      return shownWidth(div.querySelector("img")!);
    };
    expect(width('width="132"')).toBe(132);
    expect(width('width="132" style="width:100px"')).toBe(100);
    expect(width('style="width:2.54cm"')).toBe(96);
    expect(width('style="width:1.5in"')).toBe(144);
    expect(width('style="width:72pt"')).toBe(96);
    // Prozent von einer Mail in üblicher Breite, höchstens max-width.
    expect(width('width="100%"')).toBe(600);
    expect(width('style="width:100%;max-width:320px"')).toBe(320);
    expect(width('style="width:auto"')).toBe(null);
    expect(width("")).toBe(null);
  });
});
