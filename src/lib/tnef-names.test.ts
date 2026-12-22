// @vitest-environment node
import { describe, expect, it } from "vitest";
import { winmailDat } from "../../dev/tnef";
import { tnefRisk } from "./risky-attachment";

const chars = (value: string) => [...value].map((char) => char.charCodeAt(0));
const utf16 = (value: string) => chars(value).flatMap((code) => [code, 0]);
const u32 = (value: number) => [
  value & 0xff,
  (value >> 8) & 0xff,
  (value >> 16) & 0xff,
  value >>> 24,
];
const PDF = Uint8Array.from(chars("%PDF-1.4"));

const PT_STRING8 = 0x1e;
const PT_UNICODE = 0x1f;
const PT_BINARY = 0x02;

const withRaw = (...raw: number[][]) =>
  tnefRisk(winmailDat([{ shortName: "Angebot.pdf", data: PDF, raw }]));

/** Eine Eigenschaft mit einem Wert und den Bytes, die ihn auf vier auffüllen. */
const property = (id: number[], type: number, value: number[], filling: number[]) => [
  ...[type, 0, ...id],
  ...u32(1),
  ...u32(value.length),
  ...value,
  ...filling,
];
const longName = (type: number, value: number[], filling: number[]) =>
  property([0x07, 0x37], type, value, filling); // PidTagAttachLongFilename
const displayName = (value: number[], filling: number[]) =>
  property([0x01, 0x30], PT_STRING8, value, filling); // PidTagDisplayName

describe("tnefNames", () => {
  it("liest einen Namen auch mit den Bytes, die ihn auffüllen, wie tnefparse", () => {
    // parse_property in tnefparse/mapi.py (1.4) nimmt den Wert in seiner aufgefüllten Länge.
    expect(withRaw(longName(PT_STRING8, chars("setup12.e"), [...chars("xe"), 0]))).toBe(
      "riskyInArchive",
    );
    expect(withRaw(longName(PT_UNICODE, utf16("setup.exe").slice(0, -1), [0, 0, 0]))).toBe(
      "riskyInArchive",
    );
    expect(withRaw(longName(PT_STRING8, chars("Angebot.p"), [...chars("df"), 0]))).toBeNull();
  });

  it("liest einen Namen auch ohne die Bytes, die ihn auffüllen, wie ytnef und tnef", () => {
    expect(withRaw(longName(PT_STRING8, chars("setup.exe"), chars("abc")))).toBe("riskyInArchive");
    expect(withRaw(longName(PT_STRING8, chars("Angebot12.pdf"), chars("abc")))).toBeNull();
  });

  it("liest auch den Anzeigenamen mit und ohne die Bytes, die ihn auffüllen", () => {
    expect(withRaw(displayName(chars("setup12.e"), [...chars("xe"), 0]))).toBe("riskyInArchive");
    expect(withRaw(displayName(chars("setup.exe"), chars("abc")))).toBe("riskyInArchive");
    expect(withRaw(displayName(chars("Angebot.p"), [...chars("df"), 0]))).toBeNull();
  });

  it("liest einen Unicode-Namen mit ungerader Länge, wie tnef und tnefparse", () => {
    expect(withRaw(longName(PT_UNICODE, [...utf16("setup.exe"), 0], [0]))).toBe("riskyInArchive");
    expect(withRaw(longName(PT_UNICODE, [...utf16("Angebot.pdf"), 0], [0]))).toBeNull();
  });

  it("liest auch den Inhalt einer Eigenschaft, die über ihre Nummer benannt ist", () => {
    const inside = (shortName: string) => {
      const data = [...winmailDat([{ shortName, data: PDF }])];
      const filling = new Array((4 - (data.length % 4)) % 4).fill(0);
      return [
        ...[PT_BINARY, 1, 1, 0x80, ...new Array(16).fill(0), ...u32(0), ...u32(0x3701)],
        ...[...u32(1), ...u32(data.length), ...data, ...filling],
      ];
    };
    expect(withRaw(inside("setup.exe"))).toBe("riskyInArchive");
    expect(withRaw(inside("Angebot.pdf"))).toBeNull();
  });
});
