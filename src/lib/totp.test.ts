import { describe, expect, it } from "vitest";
import { fromBase32, otpauthUrl, toBase32, totp, verifyTotp } from "./totp";

// RFC 6238, appendix B: the SHA-1 secret is the ASCII text "12345678901234567890".
const rfcSecret = toBase32(new TextEncoder().encode("12345678901234567890"));

describe("totp", () => {
  it("matches the RFC 6238 test vectors (last six digits)", async () => {
    expect(await totp(rfcSecret, 59_000)).toBe("287082");
    expect(await totp(rfcSecret, 1_111_111_109_000)).toBe("081804");
    expect(await totp(rfcSecret, 1_234_567_890_000)).toBe("005924");
  });

  it("matches the other RFC 6238 test vectors (appendix B, SHA-1)", async () => {
    expect(await totp(rfcSecret, 1_111_111_111_000)).toBe("050471");
    expect(await totp(rfcSecret, 2_000_000_000_000)).toBe("279037");
    expect(await totp(rfcSecret, 20_000_000_000_000)).toBe("353130");
  });

  it("matches the HOTP values of RFC 4226, appendix D, for the counters 0 to 9", async () => {
    const codes = await Promise.all(
      Array.from({ length: 10 }, (_, counter) => totp(rfcSecret, counter * 30_000)),
    );
    expect(codes).toEqual([
      ...["755224", "287082", "359152", "969429", "338314"],
      ...["254676", "287922", "162583", "399871", "520489"],
    ]);
  });

  it("accepts the neighbouring time steps only", async () => {
    const now = 1_234_567_890_000;
    expect(await verifyTotp(rfcSecret, await totp(rfcSecret, now - 30_000), now)).toBe(true);
    expect(await verifyTotp(rfcSecret, await totp(rfcSecret, now - 90_000), now)).toBe(false);
  });

  // RFC 4648, section 10; the app writes no padding.
  const base32Vectors = [
    ["", ""],
    ["f", "MY"],
    ["fo", "MZXQ"],
    ["foo", "MZXW6"],
    ["foob", "MZXW6YQ"],
    ["fooba", "MZXW6YTB"],
    ["foobar", "MZXW6YTBOI"],
  ] as const;

  it("encodes base32 as in RFC 4648, without padding", () => {
    for (const [text, encoded] of base32Vectors)
      expect(toBase32(new TextEncoder().encode(text))).toBe(encoded);
    expect(toBase32(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0, 0]))).toBe(
      "7777777766666666".replace(/6/g, "A"),
    );
  });

  it("decodes base32 as in RFC 4648, in either case, with spaces or padding", () => {
    for (const [text, encoded] of base32Vectors)
      expect(new TextDecoder().decode(fromBase32(encoded))).toBe(text);
    expect(new TextDecoder().decode(fromBase32("mzxw 6ytb-oi======"))).toBe("foobar");
    expect([...fromBase32("77777777AAAAAAAA")]).toEqual([255, 255, 255, 255, 255, 0, 0, 0, 0, 0]);
  });

  it("round-trips base32 and builds the otpauth URL", () => {
    expect(new TextDecoder().decode(fromBase32(rfcSecret))).toBe("12345678901234567890");
    expect(otpauthUrl("ABC", "max@weber.test")).toBe(
      "otpauth://totp/Kontext:max%40weber.test?secret=ABC&issuer=Kontext&algorithm=SHA1&digits=6&period=30",
    );
  });
});
