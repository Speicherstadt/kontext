// @vitest-environment node
import { describe, expect, it } from "vitest";
import { base64url, randomSecret, sha256Hex } from "./secrets";

describe("secrets", () => {
  it("writes bytes as base64url without padding", () => {
    expect(base64url(new Uint8Array([0xfb, 0xff, 0, 1]))).toBe("-_8AAQ");
    expect(base64url(new Uint8Array([0xfb, 0xff]).buffer)).toBe("-_8");
    // Nur der Ausschnitt, nicht der ganze Puffer dahinter.
    expect(base64url(new Uint8Array([1, 0xfb, 0xff]).subarray(1))).toBe("-_8");
  });

  it("makes secrets of as many random bytes as asked, 32 by default", () => {
    expect(randomSecret()).toMatch(/^[\w-]{43}$/);
    expect(randomSecret(16)).toMatch(/^[\w-]{22}$/);
    expect(randomSecret()).not.toBe(randomSecret());
  });

  it("hashes as FIPS 180-4 says, text as UTF-8", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    // printf 'Grün' | sha256sum
    expect(await sha256Hex("Grün")).toBe(
      "995223df54c67b633d920845f5c82356e0c9e72a2c91b38faf2e80f5a5ff5da5",
    );
  });
});
