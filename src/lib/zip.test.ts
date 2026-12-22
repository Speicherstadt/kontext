import { describe, expect, it } from "vitest";
import { crc32, uniqueNames, zipStored } from "./zip";

const text = (value: string) => new TextEncoder().encode(value);

/** Reads a ZIP the way unzip does: from the end record through the central directory. */
const readZip = (zip: Uint8Array) => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  expect(at + view.getUint32(end + 12, true)).toBe(end);
  return Array.from({ length: count }, () => {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength;
    // The local header says the same, and the data follows it.
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    expect(view.getUint32(local + 14, true)).toBe(crc);
    const start = local + 30 + view.getUint16(local + 26, true);
    const data = zip.slice(start, start + size);
    expect(crc32(data)).toBe(crc);
    return { name, flags, method, data: new TextDecoder().decode(data) };
  });
};

describe("crc32", () => {
  it("matches the check value of CRC-32/ISO-HDLC", () => {
    expect(crc32(text("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    expect(crc32(text("The quick brown fox jumps over the lazy dog"))).toBe(0x414fa339);
  });
});

describe("zipStored", () => {
  it("holds each file as it is, under its UTF-8 name", () => {
    const zip = zipStored([
      { name: "Lieferschein-48211.pdf", data: text("%PDF-1.4 …") },
      { name: "Datenblatt Förderhöhe.txt", data: text("Förderhöhe max. 6 m") },
      { name: "leer", data: new Uint8Array() },
    ]);
    expect(readZip(zip)).toEqual([
      { name: "Lieferschein-48211.pdf", flags: 0x0800, method: 0, data: "%PDF-1.4 …" },
      { name: "Datenblatt Förderhöhe.txt", flags: 0x0800, method: 0, data: "Förderhöhe max. 6 m" },
      { name: "leer", flags: 0x0800, method: 0, data: "" },
    ]);
  });

  it("dates the files in MS-DOS time", () => {
    const zip = zipStored([{ name: "a", data: text("a") }], new Date(2026, 10, 5, 14, 30, 59));
    const view = new DataView(zip.buffer);
    expect(view.getUint16(10, true)).toBe((14 << 11) | (30 << 5) | 29);
    expect(view.getUint16(12, true)).toBe((46 << 9) | (11 << 5) | 5);
  });

  it("is an empty archive without files", () => {
    expect(zipStored([])).toEqual(
      new Uint8Array([0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)]),
    );
  });
});

describe("uniqueNames", () => {
  it("numbers a name that came before, before its extension", () => {
    expect(uniqueNames(["Rechnung.pdf", "rechnung.PDF", "Rechnung.pdf", "Foto"])).toEqual([
      "Rechnung.pdf",
      "rechnung (2).PDF",
      "Rechnung (3).pdf",
      "Foto",
    ]);
  });

  it("skips a number another file already has", () => {
    expect(uniqueNames(["a (2).txt", "a.txt", "a.txt", "Foto", "Foto", ".profile"])).toEqual([
      "a (2).txt",
      "a.txt",
      "a (3).txt",
      "Foto",
      "Foto (2)",
      ".profile",
    ]);
  });

  it("takes the next number when shortening makes the numbered name one already taken", () => {
    // 255 Bytes: gekürzt endet der Name selbst auf " (2).txt", wie der mit der Nummer 2.
    const stem = "x".repeat(247);
    const long = `${stem} (2)${"y".repeat(10)}.txt`;
    expect(uniqueNames([long, long])).toEqual([`${stem} (2).txt`, `${stem} (3).txt`]);
  });

  it("keeps a sender's long name within the 255 bytes a file system allows, with its extension", () => {
    // ext4, APFS and NTFS refuse longer names: unzip stops with "File name too long".
    const long = `${"Ä".repeat(200)}😀.pdf`;
    const names = uniqueNames([long, long]);
    for (const name of names) {
      expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255);
      expect(name).toMatch(/^Ä+.*\.pdf$/u);
      // Cut between characters, never inside one.
      expect(name).not.toMatch(/[\uD800-\uDFFF]/u);
    }
    expect(new Set(names).size).toBe(2);
  });

  it("shortens a long name to the longest stem of whole characters that fits", () => {
    // 255 Bytes: ".pdf" lässt 251 für den Stamm, also 125 "Ä" zu je zwei; vor " (2).pdf" 123.
    const long = `${"Ä".repeat(200)}.pdf`;
    expect(uniqueNames([long, long])).toEqual([
      `${"Ä".repeat(125)}.pdf`,
      `${"Ä".repeat(123)} (2).pdf`,
    ]);
    // Ein Zeichen aus vier Bytes, das nicht mehr ganz passt, fällt ganz weg.
    expect(uniqueNames([`${"a".repeat(249)}😀b.pdf`])).toEqual([`${"a".repeat(249)}.pdf`]);
  });

  it("leaves no space before the extension of a shortened name", () => {
    // Von 251 Bytes für den Stamm ist das letzte ein Leerzeichen; es fällt weg.
    expect(uniqueNames([`${"a".repeat(250)} Anlage.pdf`])).toEqual([`${"a".repeat(250)}.pdf`]);
  });

  it("reads a name's length a few times, however long the name is", () => {
    const long = `${"Ä".repeat(3000)}.pdf`;
    expect(encodings(() => uniqueNames([long, long]))).toBeLessThan(20);
  });

  it("goes on counting where the last file of the same name stopped", () => {
    const names = uniqueNames(Array.from({ length: 1001 }, () => "Rechnung.pdf"));
    expect(names.slice(0, 2)).toEqual(["Rechnung.pdf", "Rechnung (2).pdf"]);
    expect(names.slice(9, 11)).toEqual(["Rechnung (10).pdf", "Rechnung (11).pdf"]);
    expect(names.slice(-2)).toEqual(["Rechnung (1000).pdf", "Rechnung (1001).pdf"]);
    expect(new Set(names).size).toBe(1001);
  });

  // Gezählt wird, wie oft ein Name vermessen wird: je Datei eine feste Zahl von Malen, gleich
  // wie viele Nummern schon vergeben sind.
  it.each([
    ["the same name", () => "Rechnung.pdf", (n: number) => `Rechnung (${n}).pdf`],
    [
      "names that differ in case only",
      (index: number) => `${mixedCase("rechnungen", index)}.pdf`,
      (n: number) => expect.stringMatching(new RegExp(`^rechnungen \\(${n}\\)\\.pdf$`, "i")),
    ],
    [
      "long names that are the same once shortened",
      (index: number) => `${"x".repeat(251)}${index}.pdf`,
      (n: number) => `${"x".repeat(251 - ` (${n})`.length)} (${n}).pdf`,
    ],
  ])("numbers 500 files with %s, each from where the last one stopped", (_, name, numbered) => {
    const input = Array.from({ length: 500 }, (_, index) => name(index));
    const output: string[] = [];
    const measured = encodings(() => output.push(...uniqueNames(input)));
    expect(output.slice(1)).toEqual(input.slice(1).map((_, index) => numbered(index + 2)));
    expect(measured).toBeLessThan(20 * input.length);
  });

  it("measures of a long name what can fit, however many numbers are taken", () => {
    // 300 vergebene Nummern, dann zweimal derselbe Name von 100.000 Zeichen: Für jede Nummer
    // zählen nur die Zeichen, die in einen Namen passen.
    const numbered = (n: number) => `${"x".repeat(255 - ` (${n})`.length)} (${n})`;
    const input = [
      ...Array.from({ length: 300 }, (_, index) => numbered(index + 2)),
      ...Array.from({ length: 2 }, () => "x".repeat(100_000)),
    ];
    const output: string[] = [];
    const measured = encodings(
      () => output.push(...uniqueNames(input)),
      (text) => text.length,
    );
    expect(output.slice(-2)).toEqual(["x".repeat(255), numbered(302)]);
    expect(measured).toBeLessThan(4 * input.join("").length);
  });
});

/** `word`, je Bit von `index` ein Buchstabe groß: 1.024 Schreibweisen von zehn Buchstaben. */
const mixedCase = (word: string, index: number) =>
  Array.from(word, (char, bit) => ((index >> bit) & 1 ? char.toUpperCase() : char)).join("");

/**
 * Wie oft `run` einen Text in UTF-8 kodiert: so misst uniqueNames die Länge eines Namens. Mit
 * `weight` zählt jeder Text so viel, etwa seine Länge.
 */
const encodings = (run: () => unknown, weight = (_text: string) => 1): number => {
  const { encode } = TextEncoder.prototype;
  let count = 0;
  TextEncoder.prototype.encode = function (...input) {
    count += weight(input[0] ?? "");
    return encode.apply(this, input);
  };
  try {
    run();
  } finally {
    TextEncoder.prototype.encode = encode;
  }
  return count;
};
