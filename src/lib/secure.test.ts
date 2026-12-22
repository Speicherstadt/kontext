// @vitest-environment node
import { decryptKey, generateKey, readPrivateKey } from "openpgp";
import { describe, expect, it } from "vitest";
import { base64ToBytes, bytesToBase64 } from "./bytes";
import {
  fragmentToKey,
  keyToFragment,
  newSecureKey,
  seal,
  secureCode,
  unseal,
  unwrapForSender,
  wrapForSender,
} from "./secure";

describe("base64", () => {
  it("matches the test vectors of RFC 4648, section 10", () => {
    const vectors = [
      ["", ""],
      ["f", "Zg=="],
      ["fo", "Zm8="],
      ["foo", "Zm9v"],
      ["foob", "Zm9vYg=="],
      ["fooba", "Zm9vYmE="],
      ["foobar", "Zm9vYmFy"],
    ] as const;
    for (const [text, encoded] of vectors) {
      expect(bytesToBase64(new TextEncoder().encode(text))).toBe(encoded);
      expect(new TextDecoder().decode(base64ToBytes(encoded))).toBe(text);
    }
  });

  it("encodes more bytes than fit into one call of String.fromCharCode", () => {
    const bytes = Uint8Array.from(
      { length: 0x8000 * 2 + 5 },
      (_, at) => (at * 7 + (at >> 8)) & 255,
    );
    const encoded = bytesToBase64(bytes);
    expect(encoded).toBe(Buffer.from(bytes).toString("base64"));
    expect(base64ToBytes(encoded)).toEqual(bytes);
  });

  it("writes the key into the link as base64url without padding", () => {
    expect(keyToFragment(new Uint8Array([251, 255, 0, 1, 2]))).toBe("-_8AAQI");
    expect([...fragmentToKey("#-_8AAQI")]).toEqual([251, 255, 0, 1, 2]);
  });
});

describe("confidential messages in the browser", () => {
  it("sealed with the link's key, opened only with it, a change is noticed", async () => {
    const key = newSecureKey();
    const fragment = keyToFragment(key);
    expect(fragment).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const sealed = await seal(key, { subject: "Befund", text: "Werte: 42" });
    expect(sealed).not.toContain("Werte");
    await expect(unseal(fragmentToKey(`#${fragment}`), sealed)).resolves.toEqual({
      subject: "Befund",
      text: "Werte: 42",
    });
    await expect(unseal(newSecureKey(), sealed)).rejects.toThrow();
    const changed = `${sealed.slice(0, 30)}${sealed[30] === "A" ? "B" : "A"}${sealed.slice(31)}`;
    await expect(unseal(key, changed)).rejects.toThrow();
  });

  it("codes are short to say and differ", () => {
    expect(secureCode()).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(secureCode()).not.toBe(secureCode());
  });

  it("the sender keeps the key locked with their own OpenPGP key", async () => {
    const { privateKey, publicKey } = await generateKey({
      type: "ecc",
      curve: "curve25519Legacy",
      userIDs: [{ email: "jonas@w.test" }],
      passphrase: "lang genug hier",
      format: "armored",
    });
    const key = newSecureKey();
    const wrapped = await wrapForSender(key, publicKey);
    const open = await decryptKey({
      privateKey: await readPrivateKey({ armoredKey: privateKey }),
      passphrase: "lang genug hier",
    });
    expect(await unwrapForSender(wrapped, open)).toEqual(key);
  }, 20_000);
});
