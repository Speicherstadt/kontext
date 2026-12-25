import { describe, expect, it } from "vitest";
import { isStalwartId, lastingId, mailKey } from "./mail-id";

// Stalwart 1.3.2: Kennung = Unterhaltung << 32 | Mail (crates/types/src/id.rs), geschrieben mit den
// Ziffern abcdefghijklmnopqrstuvwxyz792013 (encodify 1.0.3, src/base32/alphabet.rs und numeric.rs).
describe("lastingId", () => {
  it("bleibt gleich, wenn Stalwart die Unterhaltung zusammenlegt", () => {
    // Am echten Stalwart gesehen: dieselbe Mail vor und nach dem Zusammenlegen.
    expect(lastingId("caaaaaar")).toBe(lastingId("buaaaaar"));
  });

  it("nimmt genau die unteren 32 Bit", () => {
    // Aus der Doku von encodify: „singleton“ ist 20080258862541, die unteren 32 Bit sind
    // 1286753741 = 1·32⁶ + 6·32⁵ + 11·32⁴ + 4·32³ + 19·32² + 14·32 + 13.
    expect(lastingId("singleton")).toBe("bgleton");
    // Höchste Mail (2³² − 1) in Unterhaltung 0 und 1: Beide teilen sich die siebte Ziffer von hinten.
    expect(lastingId("d333333")).toBe("d333333");
    expect(lastingId("h333333")).toBe("d333333");
    expect(lastingId("eaaaaaa")).toBe("a");
  });

  it("hält verschiedene Mails auseinander, auch in derselben Unterhaltung", () => {
    expect(lastingId("caaaaaar")).not.toBe(lastingId("caaaaaas"));
    // Unterscheiden sich nur in einem der zwei Bits, die sich die siebte Ziffer mit der
    // Unterhaltung teilt.
    expect(lastingId("caaaaaar")).not.toBe(lastingId("cbaaaaar"));
  });

  it("lässt Kennungen anderer Server ganz", () => {
    const others = [
      "M6d99c4e8b2f1a0b9c8d7e6f5",
      "mail-caaaaaar",
      "Caaaaaar",
      "caaaaa4r",
      // Nie so geschrieben: mit führender Null, länger als 64 Bit, darüber hinaus.
      "acaaaaaar",
      "caaaaaaaaaaaar",
      "qaaaaaaaaaaaa",
      "",
    ];
    for (const id of others) {
      expect(isStalwartId(id)).toBe(false);
      expect(lastingId(id)).toBe(id);
    }
    expect(isStalwartId("p333333333333")).toBe(true);
    expect(isStalwartId("a")).toBe(true);
  });
});

it("mailKey trennt Konten: Dieselbe Nummer gibt es in jedem", () => {
  expect(mailKey("c", "caaaaaar")).toBe(mailKey("c", "buaaaaar"));
  expect(mailKey("c", "caaaaaar")).not.toBe(mailKey("d", "caaaaaar"));
});
