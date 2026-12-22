import { describe, expect, it } from "vitest";
import { base64ToBytes, concatBytes, fromBase64url, toBase64url } from "./bytes";

describe("bytes", () => {
  it("writes base64url without padding, of a view only its own part", () => {
    const bytes = new Uint8Array([1, 0xfb, 0xff]);
    expect(toBase64url(bytes.buffer)).toBe("Afv_");
    expect(toBase64url(bytes.subarray(1))).toBe("-_8");
    expect([...fromBase64url("-_8")]).toEqual([0xfb, 0xff]);
  });

  it("throws on text that is no base64", () => {
    expect(() => base64ToBytes("a!b")).toThrow();
    expect(() => fromBase64url("a!b")).toThrow();
  });

  it("joins the parts in order, empty ones too", () => {
    const parts = [new Uint8Array([1, 2]), new Uint8Array(), new Uint8Array([3])];
    expect([...concatBytes(parts)]).toEqual([1, 2, 3]);
    expect(concatBytes([])).toHaveLength(0);
  });
});
