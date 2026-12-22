// @vitest-environment node
import forge from "node-forge";
import { describe, expect, it } from "vitest";
import { rawEcdsaSignature } from "./smime-cert";

/** DER von Hand (X.690 §8.3, §8.9): SEQUENCE aus zwei INTEGER mit diesen Inhaltsbytes. */
const ecdsaSigValue = (r: number[], s: number[]) =>
  new Uint8Array([0x30, r.length + s.length + 4, 0x02, r.length, ...r, 0x02, s.length, ...s]);

describe("rawEcdsaSignature", () => {
  it("writes r and s side by side, each as long as the curve (IEEE P1363)", () => {
    expect([...rawEcdsaSignature(forge, ecdsaSigValue([1, 2, 3, 4], [5, 6, 7, 8]), 4)]).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
  });

  it("drops the zero DER puts before a high bit, and pads a short value on the left", () => {
    // X.690 §8.3.3: Ein INTEGER steht im Zweierkomplement, 0x80… bekommt also 0x00 davor.
    expect([...rawEcdsaSignature(forge, ecdsaSigValue([0, 0x80, 0, 0, 1], [0x7f]), 4)]).toEqual([
      0x80, 0, 0, 1, 0, 0, 0, 0x7f,
    ]);
    expect([...rawEcdsaSignature(forge, ecdsaSigValue([0], [1, 0]), 2)]).toEqual([0, 0, 1, 0]);
    // Mehr Nullen, als DER erlaubt (§8.3.2), zählen nicht zur Länge.
    expect([...rawEcdsaSignature(forge, ecdsaSigValue([0, 0, 0], [1]), 2)]).toEqual([0, 0, 0, 1]);
  });

  it("refuses a value longer than the curve", () => {
    expect(() => rawEcdsaSignature(forge, ecdsaSigValue([1, 2, 3], [1]), 2)).toThrow(
      "ECDSA: Wert zu lang",
    );
    // Eine Null davor ändert daran nichts: 0x00 0x01 0x02 0x03 bleibt drei Bytes lang.
    expect(() => rawEcdsaSignature(forge, ecdsaSigValue([0, 1, 2, 3], [1]), 2)).toThrow(
      "ECDSA: Wert zu lang",
    );
  });
});
