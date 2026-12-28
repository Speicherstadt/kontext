import { describe, expect, it } from "vitest";
import { type TnefInput, winmailDat } from "../../dev/tnef";
import { cpuTime } from "./cpu-time";
import { inSmallHeap } from "./small-heap";
import { isTnef, tnefFiles } from "./tnef";
import { tnefNames } from "./tnef-names";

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

  it("reads no further than the first file past 200", () => {
    // Danach folgt ein abgebrochenes Attribut; wer weiterliest, gibt null zurück.
    const file = [...REND_DATA, ...attachData(2, "abc")];
    const files = (count: number) => Array.from({ length: count }, () => file);
    expect(names(stream(...files(200), REND_DATA, [2]))).toBeUndefined();
    expect(names(stream(...files(201), REND_DATA, [2]))).toHaveLength(201);
    expect(names(stream(...files(300)))).toHaveLength(201);
  });

  it("skips an attachment attribute before the first attachment begins", () => {
    const dat = stream(attachData(2, "vor"), REND_DATA, attachData(2, "abc"));
    expect(names(dat)).toEqual(["anhang=abc"]);
  });
});

describe("tnefNames", () => {
  const title = (level: number, text: string) => attribute(level, 0x00018010, ascii(text));

  it("nennt jeden Namen jedes Anhangs, auch ohne Datei und auf der Ebene der Nachricht", () => {
    const dat = stream(
      REND_DATA,
      title(2, "kurz.txt\0"),
      attachData(2, "abc"),
      properties(stringProperty(LONG_NAME, "lang.txt"), stringProperty(LONG_NAME, "zwei.txt")),
      REND_DATA,
      title(2, "ohne.txt"),
      title(1, "nachricht.txt"),
    );
    expect(tnefNames(dat)).toEqual([
      "kurz.txt",
      "lang.txt",
      "zwei.txt",
      "ohne.txt",
      "nachricht.txt",
    ]);
  });

  it("liest die 8-Bit-Namen in der Codepage von attOemCodepage", () => {
    // 0xb3 ist in windows-1250 ein ł, in windows-1252 ein ³.
    const file: TnefInput = {
      shortName: "\xb3.txt",
      data: bytes("x"),
      texts: [[LONG_NAME, "\xb3.pdf"]],
    };
    const dat = winmailDat([file], { oemCodepage: 1250 });
    expect(tnefNames(dat)).toEqual(["ł.txt", "ł.pdf"]);
  });

  it("liest auch eine winmail.dat, die in PidTagAttachDataBinary steht", () => {
    const data = winmailDat([{ shortName: "innen.txt", data: bytes("abc") }]);
    const dat = winmailDat([{ shortName: "winmail.dat", data, dataInProperties: true }]);
    expect(tnefNames(dat)).toEqual(["winmail.dat", "innen.txt"]);
  });

  describe("mit Daten in den Eigenschaften", () => {
    const [BINARY, OBJECT, DISPLAY_NAME] = [0x0102, 0x000d, 0x3001];
    /** IID_IMessage, wie sie in IPM-DistList.tnef (tnefparse) vor dem Strom steht. */
    const IID = [7, 3, 2, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46];
    const dataProperty = (type: number, data: number[]) => [
      ...u16(type),
      ...u16(0x3701),
      ...u32(1),
      ...u32(data.length),
      ...data,
      ...Array.from({ length: (4 - (data.length % 4)) % 4 }, () => 0),
    ];
    const subject = stringProperty(DISPLAY_NAME, "Betreff");
    const item = dataProperty(OBJECT, [...IID, ...stream(title(2, "innen.txt"))]);
    const file = dataProperty(OBJECT, [...IID, ...ascii("abc")]);
    const TITLE = title(2, "Untitled Attachment\0");

    it("nennt den Betreff eines Outlook-Elements nicht", () => {
      expect(tnefNames(stream(REND_DATA, TITLE, properties(subject, item)))).toEqual([
        "Untitled Attachment",
        "innen.txt",
      ]);
    });

    it("nennt den Anzeigenamen, wenn vor dem Strom keine IID_IMessage steht", () => {
      const other = dataProperty(OBJECT, [
        ...ascii("MZ".padEnd(16, "\0")),
        ...stream(title(2, "innen.txt")),
      ]);
      expect(tnefNames(stream(REND_DATA, TITLE, properties(subject, other)))).toEqual([
        "Untitled Attachment",
        "Betreff",
        "innen.txt",
      ]);
    });

    // tnefparse 1.4 speichert ein Element ohne Titel und ohne kurzen Namen unter dem Anzeigenamen.
    it.each([
      ["ohne Titel", stream(REND_DATA, properties(subject, item)), []],
      [
        "ohne Titel hinter einem mit Titel",
        stream(REND_DATA, TITLE, REND_DATA, properties(subject, item)),
        ["Untitled Attachment"],
      ],
      [
        "mit einem Titel nur auf der Ebene der Nachricht",
        stream(REND_DATA, title(1, "Untitled Attachment"), properties(subject, item)),
        ["Untitled Attachment"],
      ],
      [
        "mit leerem kurzem Namen",
        stream(REND_DATA, TITLE, properties(stringProperty(0x3704, "\0"), subject, item)),
        ["Untitled Attachment", ""],
      ],
    ])("nennt den Anzeigenamen eines Elements %s", (_, dat, others) => {
      expect(tnefNames(dat)).toEqual([...others, "Betreff", "innen.txt"]);
    });

    it.each([
      ["davor", stream(REND_DATA, TITLE, properties(subject, file, item))],
      ["dahinter", stream(REND_DATA, TITLE, properties(subject, item, file))],
      [
        "in attAttachData",
        stream(REND_DATA, TITLE, attachData(2, "abc"), properties(subject, item)),
      ],
      [
        "in attAttachData danach",
        stream(REND_DATA, TITLE, properties(subject, item), attachData(2, "abc")),
      ],
    ])("nennt den Anzeigenamen, wenn neben dem Element andere Daten stehen: %s", (_, dat) => {
      expect(tnefNames(dat)).toEqual(["Untitled Attachment", "Betreff", "innen.txt"]);
    });

    it("liest einen Strom hinter einer IID auch als PT_BINARY", () => {
      const binary = dataProperty(BINARY, [...IID, ...stream(title(2, "innen.txt"))]);
      expect(tnefNames(stream(REND_DATA, title(2, "a.dat"), properties(binary)))).toEqual([
        "a.dat",
        "innen.txt",
      ]);
    });

    it.each([BINARY, OBJECT])(
      "ist null, wenn an beiden Stellen ein Strom beginnt (Typ %i)",
      (type) => {
        const second = [...stream(title(2, "innen.txt"))];
        const both = [...stream(attribute(1, 0x00069006, [0, ...second]))];
        expect(tnefNames(stream(REND_DATA, properties(dataProperty(type, both))))).toBeNull();
      },
    );
  });

  it("ist null, wenn der Strom oder einer darin abbricht", () => {
    const whole = winmailDat([{ shortName: "a.txt", data: bytes("abc") }]);
    const broken = whole.subarray(0, whole.length - 5);
    expect(tnefNames(broken)).toBeNull();
    expect(tnefNames(winmailDat([{ shortName: "b.dat", data: broken }]))).toBeNull();
  });

  it("liest sehr viele Ströme ineinander bis zum innersten", () => {
    // Jede Hülle ist Signatur, Schlüssel und ein attAttachData; dahinter steht ihre Prüfsumme.
    const depth = 100_000;
    const hull = 6 + 9;
    const inner = stream(title(2, "innen.txt"));
    const dat = new Uint8Array(depth * (hull + 2) + inner.length);
    const view = new DataView(dat.buffer);
    for (let n = 0; n < depth; n++) {
      view.setUint32(n * hull, 0x223e9f78, true);
      dat[n * hull + 6] = 2;
      view.setUint32(n * hull + 7, 0x0006800f, true);
      view.setUint32(n * hull + 11, dat.length - (n + 1) * (hull + 2), true);
    }
    dat.set(inner, depth * hull);
    expect(tnefNames(dat)).toEqual(["innen.txt"]);
  });

  it("nimmt den Strom am Anfang einer Datei, auch wenn 16 Bytes dahinter einer beginnt", () => {
    // Der zweite liegt im ersten Attribut des ersten und hält dessen übrige Attribute als Daten.
    const rest = [...REND_DATA, ...title(2, "innen.txt")];
    const second = [...stream(), 1, ...u32(0x00069006), ...u32(rest.length)];
    const inner = [...stream(attribute(1, 0x00069006, [0, ...second])), ...rest];
    expect(tnefNames(new Uint8Array(inner.slice(16)))).toEqual([]);
    const dat = stream(REND_DATA, title(2, "a.dat"), attribute(2, 0x0006800f, inner));
    expect(tnefNames(dat)).toEqual(["a.dat", "innen.txt"]);
  });

  it("liest Ströme, die sich überlappen, nicht mit jeder Schicht doppelt", () => {
    // Je Schicht beginnt ein Strom am Anfang und einer 16 Bytes dahinter, im ersten Attribut des
    // ersten; beide enden im selben attAttachData. Doppelt gelesen gäben 14 Schichten 8.192 Namen.
    const signature = [...stream()];
    const layer = (inner: number[]) => [
      ...signature,
      ...[1, ...u32(0x00069006), ...u32(16), 0],
      ...signature,
      ...attribute(1, 0x00069006, []),
      ...attribute(2, 0x0006800f, inner),
    ];
    const inner = [...stream(title(2, "innen.txt"))];
    const dat = Array.from({ length: 14 }).reduce<number[]>((data) => layer(data), inner);
    expect(tnefNames(new Uint8Array(dat))).toEqual(["innen.txt"]);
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

/**
 * Wie `stream(REND_DATA, attachData(2, "abc"), properties(…))`, die `count` Eigenschaften als
 * Bytes am Stück: für Ströme, die als Liste von Zahlen zu groß wären.
 */
const largeStream = (count: number, ...parts: Uint8Array[]) => {
  const head = stream(REND_DATA, attachData(2, "abc"));
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const open = [2, ...u32(0x00069005), ...u32(4 + size), ...u32(count)];
  const dat = new Uint8Array(head.length + open.length + size + 2);
  [head, new Uint8Array(open), ...parts].reduce((at, part) => {
    dat.set(part, at);
    return at + part.length;
  }, 0);
  return dat;
};

/** Die Dateien, gelesen mit höchstens 50 MB Heap. */
const filesInSmallHeap = (dat: Uint8Array) => inSmallHeap("src/lib/tnef.ts", "tnefFiles", dat, 50);

/** Der Anhang „abc“, seine Bytes so, wie JSON ein Uint8Array schreibt. */
const ONE_FILE = [{ name: "anhang", data: { 0: 97, 1: 98, 2: 99 } }];

describe("tnefFiles on a large stream", () => {
  it("takes the first value of a property and reads past the others", () => {
    // PT_MV_STRING8 als langer Name: Es zählt der erste Wert, wie bei einem einzelnen.
    const values = [...u32(8), ...ascii("eins.txt"), ...u32(8), ...ascii("zwei.txt")];
    const multi = [...u16(0x101e), ...u16(LONG_NAME), ...u32(2), ...values];
    expect(names(stream(REND_DATA, attachData(2, "abc"), properties(multi)))).toEqual([
      "eins.txt=abc",
    ]);
  });

  it("takes no name from a name without a value and reads on after it", () => {
    // PT_MV_STRING8 mit null Werten: Kennung, Anzahl 0, danach gleich die nächste Eigenschaft.
    const none = [...u16(0x101e), ...u16(LONG_NAME), ...u32(0)];
    const mime = stringProperty(0x370e, "text/plain");
    const files = tnefFiles(stream(REND_DATA, attachData(2, "abc"), properties(none, mime)));
    expect(files).toMatchObject([{ name: "anhang", type: "text/plain" }]);
  });

  it("keeps the heap small for millions of empty values and properties", async () => {
    const count = 2_000_000;
    // Eine Eigenschaft PT_BINARY mit `count` leeren Werten (je nur die Größe 0), eine PT_MV_SHORT
    // mit `count` Werten (je zwei Bytes, aufgefüllt auf vier), dann `count` Eigenschaften PT_LONG
    // mit der Kennung 0 und dem Wert 0 (acht Bytes: 03 00 00 00 00 00 00 00).
    const valuesOf = (type: number) => {
      const property = new Uint8Array(8 + 4 * count);
      property.set([...u16(type), ...u16(0x1234), ...u32(count)]);
      return property;
    };
    const longs = new Uint8Array(new BigUint64Array(count).fill(3n).buffer);
    const dat = largeStream(2 + count, valuesOf(0x0102), valuesOf(0x1002), longs);
    // Der Strom selbst hat 32 MB und liegt nicht auf dem Heap.
    expect(await filesInSmallHeap(dat)).toMatchObject(ONE_FILE);
  }, 20_000);

  it("keeps the heap small for millions of attachments without a file", async () => {
    const count = 2_000_000;
    // `count` Anhänge, die nur beginnen (attAttachRendData, je 15 Bytes), dann einer mit Daten.
    const last = new Uint8Array(attachData(2, "abc"));
    const dat = new Uint8Array(6 + (count + 1) * REND_DATA.length + last.length);
    dat.set(stream());
    for (let n = 0; n <= count; n++) dat.set(REND_DATA, 6 + n * REND_DATA.length);
    dat.set(last, dat.length - last.length);
    // Der Strom selbst hat 30 MB und liegt nicht auf dem Heap.
    expect(await filesInSmallHeap(dat)).toMatchObject(ONE_FILE);
  }, 20_000);

  it("reads a name of zero bytes before its last character in about the time of any name", () => {
    // 200 lange Namen von je 2.000 Zeichen; der letzte zählt.
    const named = (name: string) =>
      stream(
        REND_DATA,
        attachData(2, "abc"),
        properties(...Array.from({ length: 200 }, () => stringProperty(LONG_NAME, name))),
      );
    const [zeros, letters] = [named(`${"\0".repeat(1999)}x`), named("a".repeat(2000))];
    expect(tnefFiles(zeros)?.[0]?.name).toHaveLength(2000);
    expect(cpuTime(() => tnefFiles(zeros)) / cpuTime(() => tnefFiles(letters))).toBeLessThan(20);
  });
});
