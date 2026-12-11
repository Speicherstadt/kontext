// @vitest-environment node
import { generateKey } from "openpgp";
import { describe, expect, it } from "vitest";
import { lockedPrivateKey, publicKeyInfo, wkdHash, zbase32 } from "./keys";

describe("OpenPGP keys", () => {
  it("reads a public key's addresses and fingerprint; a secret one only if locked", async () => {
    const { publicKey, privateKey } = await generateKey({
      type: "ecc",
      curve: "curve25519Legacy",
      userIDs: [{ name: "Jonas Weber", email: "Jonas@Weber.test" }],
      passphrase: "geheim lang genug",
      format: "armored",
    });
    const info = await publicKeyInfo(publicKey);
    expect(info?.emails).toEqual(["jonas@weber.test"]);
    expect(info?.fingerprint).toMatch(/^[0-9A-F]{40,64}$/);
    expect(await publicKeyInfo(privateKey)).toBeNull();
    expect(await lockedPrivateKey(privateKey)).toBe(info?.fingerprint);
    expect(await publicKeyInfo("kein Schlüssel")).toBeNull();
    const open = await generateKey({
      userIDs: [{ email: "x@y.test" }],
      format: "armored",
    });
    expect(await lockedPrivateKey(open.privateKey)).toBeNull();
  });

  it("names an address for WKD as the draft does", async () => {
    // The example of draft-koch-openpgp-webkey-service: "Joe.Doe" → this hash.
    expect(await wkdHash("Joe.Doe")).toBe("iy9q119eutrkn8s1mk4r39qejnbu3n5q");
  });

  it("writes z-base-32: five bits a letter, the last ones filled with zeros", () => {
    // Von Hand: 0xff = 11111 111(00) → 31, 28 → "9h"; 0x00 = 00000 000(00) → "yy".
    expect(zbase32(Uint8Array.of())).toBe("");
    expect(zbase32(Uint8Array.of(0x00))).toBe("yy");
    expect(zbase32(Uint8Array.of(0xff))).toBe("9h");
    // Das Beispiel der Beschreibung von z-base-32 (Zooko O'Whielacronx): 24 Bit → "6n9hq".
    expect(zbase32(Uint8Array.of(0xf0, 0xbf, 0xc7))).toBe("6n9hq");
    // Fünf Oktette sind genau acht Buchstaben: 00001 00010 00011 00100 00101 00110 00111 01000.
    expect(zbase32(Uint8Array.of(0x08, 0x86, 0x42, 0x98, 0xe8))).toBe("bndrfg8e");
  });
});
