import { describe, expect, it } from "vitest";
import { winmailDat } from "../../dev/tnef";
import { isTnef, tnefFiles } from "./tnef";

const bytes = (text: string) => new TextEncoder().encode(text);
const read = (data: Uint8Array) => new TextDecoder().decode(data);

describe("tnefFiles", () => {
  it("takes the files out with their long name and type", () => {
    const files = tnefFiles(
      winmailDat([
        {
          shortName: "RECHNU~1.PDF",
          longName: "Rechnung März 2026.pdf",
          type: "application/pdf",
          data: bytes("%PDF-1.4 Rechnung"),
        },
        { shortName: "notiz.txt", data: bytes("Notiz") },
      ]),
    );
    expect(files?.map(({ name, type }) => ({ name, type }))).toEqual([
      { name: "Rechnung März 2026.pdf", type: "application/pdf" },
      { name: "notiz.txt", type: "application/octet-stream" },
    ]);
    expect(read(files![0]!.data)).toBe("%PDF-1.4 Rechnung");
    expect(read(files![1]!.data)).toBe("Notiz");
  });

  it("takes the bytes from PidTagAttachDataBinary when there is no attAttachData", () => {
    // As in tnefparse's example MAPI_ATTACH_DATA_OBJ.tnef (VIA_Nytt_1402.doc and two more).
    const files = tnefFiles(
      winmailDat([
        {
          shortName: "VIA_Nytt_1402.pdf",
          type: "application/pdf",
          data: bytes("%PDF-1.4 Nytt"),
          dataInProperties: true,
        },
      ]),
    );
    expect(files?.map(({ name, type }) => ({ name, type }))).toEqual([
      { name: "VIA_Nytt_1402.pdf", type: "application/pdf" },
    ]);
    expect(read(files![0]!.data)).toBe("%PDF-1.4 Nytt");
  });

  it("reads 8-bit names in the code page attOemCodepage gives", () => {
    // "Łódź.txt" in windows-1250, as a Polish Outlook writes it.
    const shortName = String.fromCharCode(0xa3, 0xf3, 0x64, 0x9f, ...bytes(".txt"));
    const files = tnefFiles(winmailDat([{ shortName, data: bytes("x") }], { oemCodepage: 1250 }));
    expect(files?.map((file) => file.name)).toEqual(["Łódź.txt"]);
  });

  it("leaves out an embedded Outlook item", () => {
    const dat = winmailDat([
      { shortName: "Weitergeleitet", data: new Uint8Array([1, 2, 3]), embedded: true },
    ]);
    expect(tnefFiles(dat)).toEqual([]);
  });

  it("is null for what is no TNEF or breaks off", () => {
    expect(tnefFiles(bytes("kein TNEF"))).toBeNull();
    const whole = winmailDat([{ shortName: "a.txt", data: bytes("abc") }]);
    expect(tnefFiles(whole.subarray(0, whole.length - 5))).toBeNull();
  });
});

/** A TNEF stream written by hand, after [MS-OXTNEF] 2.1.3: little-endian throughout. */
const u16 = (value: number) => [value & 0xff, value >> 8];
const u32 = (value: number) => [...u16(value & 0xffff), ...u16(value >>> 16)];
const ascii = (text: string) => [...bytes(text)];
/** Level, id, length, data and a checksum (not checked). */
const attribute = (level: number, id: number, data: number[]) => [
  level,
  ...u32(id),
  ...u32(data.length),
  ...data,
  0,
  0,
];
const stream = (...attributes: number[][]) =>
  new Uint8Array([...u32(0x223e9f78), 0, 0, ...attributes.flat()]);
const REND_DATA = attribute(2, 0x00069002, [0, 0, 0, 0]);
const attachData = (level: number, text: string) => attribute(level, 0x0006800f, ascii(text));
/** attAttachment: the count of MAPI properties, then each of them. */
const properties = (...list: number[][]) =>
  attribute(2, 0x00069005, [...u32(list.length), ...list.flat()]);
/** A string property: one value, its size, the bytes padded to four. `size` may lie. */
const stringProperty = (id: number, text: string, size = text.length) => [
  ...u16(0x001e),
  ...u16(id),
  ...u32(1),
  ...u32(size),
  ...ascii(text),
  ...Array.from({ length: (4 - (text.length % 4)) % 4 }, () => 0),
];
const LONG_NAME = 0x3707;
const names = (dat: Uint8Array) => tnefFiles(dat)?.map(({ name, data }) => `${name}=${read(data)}`);

describe("tnefFiles on a stream written by hand", () => {
  it("reads past multi-valued and named properties to the long name", () => {
    const multi = [...u16(0x1003), ...u16(0x1234), ...u32(2), ...u32(7), ...u32(8)];
    const guid = Array.from({ length: 16 }, () => 0xab);
    // Named by a number, and by a name of six bytes padded to eight.
    const byNumber = [...u16(0x0003), ...u16(0x8001), ...guid, ...u32(0), ...u32(0x55), ...u32(9)];
    const byName = [
      ...u16(0x0003),
      ...u16(0x8002),
      ...guid,
      ...u32(1),
      ...u32(6),
      ...ascii("abcdef"),
      0,
      0,
      ...u32(9),
    ];
    const dat = stream(
      REND_DATA,
      attachData(2, "abc"),
      properties(multi, byNumber, byName, stringProperty(LONG_NAME, "lang.txt\0")),
    );
    expect(names(dat)).toEqual(["lang.txt=abc"]);
  });

  it("is null when a property's value runs past its attribute", () => {
    const dat = stream(
      REND_DATA,
      attachData(2, "abc"),
      properties(stringProperty(LONG_NAME, "kurz", 100)),
    );
    expect(tnefFiles(dat)).toBeNull();
  });

  it("keeps attAttachData over PidTagAttachDataBinary and over an attribute of the message", () => {
    const binary = [...u16(0x0102), ...u16(0x3701), ...u32(1), ...u32(3), ...ascii("xyz"), 0];
    const dat = stream(
      REND_DATA,
      attribute(2, 0x00018010, ascii("a.txt\0")),
      attachData(2, "abc"),
      properties(binary),
      attachData(1, "msg"),
    );
    expect(names(dat)).toEqual(["a.txt=abc"]);
  });

  it("skips an attachment attribute before the first attachment begins", () => {
    const dat = stream(attachData(2, "vor"), REND_DATA, attachData(2, "abc"));
    expect(names(dat)).toEqual(["anhang=abc"]);
  });
});

describe("isTnef", () => {
  it("knows winmail.dat by type or name", () => {
    expect(isTnef("application/ms-tnef", "winmail.dat")).toBe(true);
    expect(isTnef("application/vnd.ms-tnef", null)).toBe(true);
    expect(isTnef("application/octet-stream", "WINMAIL.DAT")).toBe(true);
    expect(isTnef("application/pdf", "winmail.pdf")).toBe(false);
  });
});

describe("tnefFiles at the edges of a stream written by hand", () => {
  it("is null when bytes too few for an attribute follow the last one", () => {
    // Elf Bytes je Attribut ohne Daten: die drei danach sind ein abgebrochenes Attribut.
    const dat = new Uint8Array([...stream(attribute(1, 0x00069006, [])), 1, 2, 3]);
    expect(tnefFiles(dat)).toBeNull();
  });

  it("is null when a single byte follows the last attribute", () => {
    // Schon ein Byte ist der Anfang eines weiteren Attributs, das abbricht.
    const dat = new Uint8Array([...stream(attribute(1, 0x00069006, [])), 1]);
    expect(tnefFiles(dat)).toBeNull();
  });

  it("reads past every value of a multi-valued string property to the long name", () => {
    // PT_MV_STRING8 mit zwei Werten ([MS-OXTNEF] 2.1.3.4): Anzahl, dann je Größe und Bytes,
    // aufgefüllt auf vier.
    const values = [...u32(5), ...ascii("eins\0"), 0, 0, 0, ...u32(4), ...ascii("zwei")];
    const multi = [...u16(0x101e), ...u16(0x1234), ...u32(2), ...values];
    const dat = stream(
      REND_DATA,
      attachData(2, "abc"),
      properties(multi, stringProperty(LONG_NAME, "lang.txt\0")),
    );
    expect(names(dat)).toEqual(["lang.txt=abc"]);
  });

  it("reads past a multi-valued property without values, whatever its type", () => {
    // Typ 0x0063 kennt [MS-OXCDATA] 2.11.1 nicht; ohne Werte ist auch keine Größe nötig.
    const empty = [...u16(0x1063), ...u16(0x1234), ...u32(0)];
    const dat = stream(
      REND_DATA,
      attachData(2, "abc"),
      properties(empty, stringProperty(LONG_NAME, "lang.txt\0")),
    );
    expect(names(dat)).toEqual(["lang.txt=abc"]);
  });
});
