// @vitest-environment node
import { describe, expect, it } from "vitest";
import { children, content, encode, encodeOid, inner, oidOf, read, TAG, whole } from "./der";

// Die Bytes sind von Hand nach X.690 gebaut: §8.1.3 (Längen), §8.19 (OBJECT IDENTIFIER).
const bytes = (...values: number[]) => Uint8Array.of(...values);
const filled = (length: number, value = 0xaa) => new Uint8Array(length).fill(value);
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
const positions = (node: { tag: number; start: number; contentStart: number; end: number }) => ({
  tag: node.tag,
  start: node.start,
  contentStart: node.contentStart,
  end: node.end,
});

describe("DER lesen: Längen (X.690 §8.1.3)", () => {
  it("liest die Kurzform: ein Oktett bis 127", () => {
    const der = bytes(0x30, 0x03, 0x02, 0x01, 0x05);
    expect(positions(read(der))).toEqual({
      tag: 0x30,
      start: 0,
      contentStart: 2,
      end: 5,
    });
    expect(positions(read(der, 2))).toEqual({
      tag: 0x02,
      start: 2,
      contentStart: 4,
      end: 5,
    });
    const longest = join(bytes(0x04, 0x7f), filled(127));
    expect(positions(read(longest))).toEqual({
      tag: 0x04,
      start: 0,
      contentStart: 2,
      end: 129,
    });
  });

  it("liest die Langform mit ein bis vier Oktetten, das höchstwertige zuerst", () => {
    expect(positions(read(join(bytes(0x04, 0x81, 0x80), filled(128))))).toEqual({
      tag: 0x04,
      start: 0,
      contentStart: 3,
      end: 131,
    });
    // 0x0102 = 258, nicht 0x0201 = 513.
    expect(positions(read(join(bytes(0x04, 0x82, 0x01, 0x02), filled(258))))).toEqual({
      tag: 0x04,
      start: 0,
      contentStart: 4,
      end: 262,
    });
    // 0x010203 = 66051.
    expect(positions(read(join(bytes(0x04, 0x83, 0x01, 0x02, 0x03), filled(66051))))).toEqual({
      tag: 0x04,
      start: 0,
      contentStart: 5,
      end: 66056,
    });
    expect(positions(read(bytes(0x04, 0x84, 0x00, 0x00, 0x00, 0x01, 0xaa)))).toEqual({
      tag: 0x04,
      start: 0,
      contentStart: 6,
      end: 7,
    });
    // Ab einem Versatz zählen die Längenoktette ab dort.
    const shifted = join(bytes(0x05, 0x00, 0x04, 0x82, 0x01, 0x00), filled(256));
    expect(positions(read(shifted, 2))).toEqual({
      tag: 0x04,
      start: 2,
      contentStart: 6,
      end: 262,
    });
  });

  it("lehnt die unbestimmte Länge (§8.1.3.6, in DER verboten) und mehr als vier Oktette ab", () => {
    expect(() => read(bytes(0x30, 0x80, 0x00, 0x00))).toThrow("DER: Länge");
    expect(() => read(join(bytes(0x04, 0x85, 0x00, 0x00, 0x00, 0x00, 0x01, 0xaa)))).toThrow(
      "DER: Länge",
    );
    expect(() => read(join(bytes(0x04, 0xff), filled(200, 0)))).toThrow("DER: Länge");
  });

  it("lehnt ein Element ab, dessen Inhalt über das Ende der Bytes reicht", () => {
    expect(() => read(bytes(0x04, 0x02, 0xaa))).toThrow("DER: zu kurz");
    expect(() => read(join(bytes(0x04, 0x81, 0x80), filled(127)))).toThrow("DER: zu kurz");
    expect(() => read(join(bytes(0x04, 0x82, 0x01, 0x00), filled(255)))).toThrow("DER: zu kurz");
    // Genau bis zum Ende reicht.
    expect(read(bytes(0x04, 0x02, 0xaa, 0xbb)).end).toBe(4);
    expect(read(bytes(0x05, 0x00)).end).toBe(2);
  });
});

describe("DER lesen: Inhalt und Kinder", () => {
  it("gibt Inhalt und ganzes Element mit ihren Bytes", () => {
    const der = bytes(0x05, 0x00, 0x04, 0x02, 0xaa, 0xbb, 0x05, 0x00);
    const node = read(der, 2);
    expect(content(node)).toEqual(bytes(0xaa, 0xbb));
    expect(whole(node)).toEqual(bytes(0x04, 0x02, 0xaa, 0xbb));
  });

  it("zählt die Elemente eines zusammengesetzten der Reihe nach auf", () => {
    // SEQUENCE { INTEGER 5, OCTET STRING aa bb, NULL }, danach ein weiteres Element.
    const der = bytes(0x30, 0x09, 0x02, 0x01, 0x05, 0x04, 0x02, 0xaa, 0xbb, 0x05, 0x00, 0x02, 0x01);
    expect(children(read(der)).map(positions)).toEqual([
      { tag: 0x02, start: 2, contentStart: 4, end: 5 },
      { tag: 0x04, start: 5, contentStart: 7, end: 9 },
      { tag: 0x05, start: 9, contentStart: 11, end: 11 },
    ]);
    expect(children(read(bytes(0x30, 0x00)))).toEqual([]);
  });

  it("zählt auch viele Elemente auf, ohne dass die Tiefe des Stapels mitwächst", () => {
    const count = 200_000;
    const body = new Uint8Array(count * 2).map((_, index) => (index % 2 ? 0x00 : 0x05));
    const found = children(read(encode(TAG.SEQUENCE, body)));
    expect(found.length).toBe(count);
    expect(positions(found.at(-1)!)).toEqual({
      tag: 0x05,
      start: 5 + (count - 1) * 2,
      contentStart: 5 + count * 2,
      end: 5 + count * 2,
    });
  });

  it("gibt ein kaputtes Kind als Fehler weiter", () => {
    expect(() => children(read(bytes(0x30, 0x03, 0x02, 0x05, 0x01)))).toThrow("DER: zu kurz");
    expect(() => children(read(bytes(0x30, 0x03, 0x02, 0x80, 0x01)))).toThrow("DER: Länge");
  });

  it("liest das eine Element in einem OCTET STRING", () => {
    const node = inner(read(bytes(0x04, 0x03, 0x02, 0x01, 0x07)));
    expect(positions(node)).toEqual({
      tag: 0x02,
      start: 2,
      contentStart: 4,
      end: 5,
    });
    expect(content(node)).toEqual(bytes(0x07));
  });
});

// Bekannte Kodierungen: sha256WithRSAEncryption (RFC 4055), ecdsa-with-SHA256 (RFC 5758),
// keyUsage (RFC 5280 §4.2.1.3), SHA-1 (RFC 3279), das Beispiel aus X.690 §8.19.5 ({2 100 3}).
const OIDS: [string, number[]][] = [
  ["1.2.840.113549.1.1.11", [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]],
  ["1.2.840.10045.4.3.2", [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]],
  ["2.5.29.15", [0x55, 0x1d, 0x0f]],
  ["1.3.14.3.2.26", [0x2b, 0x0e, 0x03, 0x02, 0x1a]],
  // 128 = 0x81 0x00: das niederwertige Oktett ist 0 und gehört trotzdem dazu.
  ["2.5.128.0.16384", [0x55, 0x81, 0x00, 0x00, 0x81, 0x80, 0x00]],
];

describe("OBJECT IDENTIFIER (X.690 §8.19)", () => {
  it("liest die Teile, je sieben Bit je Oktett, das letzte ohne das hohe Bit", () => {
    for (const [oid, body] of OIDS) {
      expect(oidOf(read(bytes(TAG.OID, body.length, ...body)))).toBe(oid);
    }
    expect(oidOf(read(bytes(TAG.OID, 0x01, 0x2a)))).toBe("1.2");
  });

  it("schreibt sie ebenso", () => {
    for (const [oid, body] of OIDS) {
      expect(encodeOid(oid)).toEqual(bytes(TAG.OID, body.length, ...body));
    }
    expect(encodeOid("1.2")).toEqual(bytes(TAG.OID, 0x01, 0x2a));
    // 2^32 = 0x90 0x80 0x80 0x80 0x00: über 32 Bit hinaus (Bitoperationen von JS enden dort).
    expect(encodeOid("1.2.4294967296")).toEqual(
      bytes(TAG.OID, 0x06, 0x2a, 0x90, 0x80, 0x80, 0x80, 0x00),
    );
    // Die größte ganze Zahl, die JavaScript genau hält: 2^53 - 1 sind 53 Einsen, zur Basis 128 also
    // erst vier (0x0f), dann sieben Mal sieben; nur das letzte Oktett ohne das hohe Bit.
    expect(encodeOid("1.2.9007199254740991")).toEqual(
      bytes(TAG.OID, 0x09, 0x2a, 0x8f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f),
    );
  });
});

describe("DER schreiben: Längen (X.690 §8.1.3, §10.1: so kurz wie möglich)", () => {
  it("schreibt bis 127 die Kurzform", () => {
    expect(encode(TAG.NULL)).toEqual(bytes(0x05, 0x00));
    expect(encode(TAG.INTEGER, bytes(0x05))).toEqual(bytes(0x02, 0x01, 0x05));
    expect(encode(TAG.OCTET_STRING, filled(127)).subarray(0, 3)).toEqual(bytes(0x04, 0x7f, 0xaa));
    expect(encode(TAG.OCTET_STRING, filled(127)).length).toBe(129);
  });

  it("schreibt ab 128 die Langform mit so wenigen Oktetten wie nötig", () => {
    const head = (length: number, headLength: number) => {
      const out = encode(TAG.OCTET_STRING, filled(length));
      expect(out.length).toBe(headLength + length);
      expect(out[headLength]).toBe(0xaa);
      return out.subarray(0, headLength);
    };
    expect(head(128, 3)).toEqual(bytes(0x04, 0x81, 0x80));
    expect(head(255, 3)).toEqual(bytes(0x04, 0x81, 0xff));
    expect(head(256, 4)).toEqual(bytes(0x04, 0x82, 0x01, 0x00));
    expect(head(258, 4)).toEqual(bytes(0x04, 0x82, 0x01, 0x02));
    expect(head(65535, 4)).toEqual(bytes(0x04, 0x82, 0xff, 0xff));
    expect(head(65536, 5)).toEqual(bytes(0x04, 0x83, 0x01, 0x00, 0x00));
    expect(head(66051, 5)).toEqual(bytes(0x04, 0x83, 0x01, 0x02, 0x03));
    expect(head(16777216, 6)).toEqual(bytes(0x04, 0x84, 0x01, 0x00, 0x00, 0x00));
  });

  it("hängt die Teile der Reihe nach an", () => {
    const out = encode(TAG.SEQUENCE, bytes(0x02, 0x01, 0x05), bytes(), bytes(0x05, 0x00));
    expect(out).toEqual(bytes(0x30, 0x05, 0x02, 0x01, 0x05, 0x05, 0x00));
    expect(out.constructor).toBe(Uint8Array);
    const long = encode(TAG.SEQUENCE, filled(100, 0x01), filled(100, 0x02));
    expect(long.subarray(0, 4)).toEqual(bytes(0x30, 0x81, 0xc8, 0x01));
    expect([long[102], long[103], long[202]]).toEqual([0x01, 0x02, 0x02]);
  });
});
