import { describe, expect, it } from "vitest";
import { fold } from "./ical-text";

describe("fold (RFC 5545 §3.1)", () => {
  it("leaves a line of 75 octets as it is", () => {
    const line = `X:${"a".repeat(73)}`;
    expect(fold(line)).toBe(line);
  });

  it("cuts after 75 octets, then after 74 plus the leading space", () => {
    const line = `DESCRIPTION:${"a".repeat(188)}`;
    expect(fold(line)).toBe(
      [`DESCRIPTION:${"a".repeat(63)}`, "a".repeat(74), "a".repeat(51)].join("\r\n "),
    );
  });

  it("does not cut inside a character", () => {
    // „ä“ braucht zwei Oktette: 2 + 36 × 2 = 74, eines mehr wären 76.
    expect(fold(`X:${"ä".repeat(40)}`)).toBe(`X:${"ä".repeat(36)}\r\n ${"ä".repeat(4)}`);
  });
});
