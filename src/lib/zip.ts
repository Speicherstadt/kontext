/**
 * A ZIP file of files as they are, without compression ("stored", method 0): what "Alle
 * herunterladen" hands over. Attachments are mostly PDFs, photos and Office files, which are
 * compressed already, so deflating them again gains little; storing needs no library.
 *
 * Layout after APPNOTE.TXT (PKWARE, 6.3.10): a local header and the data per file, then the
 * central directory and its end record. Names are UTF-8 (general purpose bit 11). No ZIP64, so
 * the whole file stays below 4 GiB and 65,535 files – far beyond what one mail can carry.
 */

export type ZipEntry = { name: string; data: Uint8Array };

const UTF8_NAMES = 0x0800;
const VERSION = 20;

const BITS = Array.from({ length: 8 });

/** Der Rest jedes Bytes nach acht Schritten durch das Polynom: 256 Zahlen, einmal gerechnet. */
const CRC_TABLE = Uint32Array.from(
  { length: 256 },
  (_, n) => BITS.reduce<number>((c) => (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1), n) >>> 0,
);

/** CRC-32 as ZIP uses it (polynomial 0xEDB88320, APPNOTE 4.4.7). */
export const crc32 = (data: Uint8Array): number =>
  (data.reduce(
    (crc, byte) => (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8),
    0xffffffff,
  ) ^
    0xffffffff) >>>
  0;

/** MS-DOS date and time, as ZIP stores them (two-second steps, from 1980). */
const dosDateTime = (now: Date) => ({
  time: (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
  date: (Math.max(now.getFullYear() - 1980, 0) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
});

type Field = [size: 2 | 4, value: number];

/** Little-endian fields of 2 or 4 bytes. */
const record = (fields: Field[]): Uint8Array =>
  Uint8Array.from(
    fields.flatMap(([size, value]) =>
      Array.from({ length: size }, (_, index) => (value >>> (8 * index)) & 0xff),
    ),
  );

const concat = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  // Der Fold trägt, wo der nächste Teil beginnt; geschrieben wird nur in den neuen Puffer.
  parts.reduce((at, part) => {
    out.set(part, at);
    return at + part.length;
  }, 0);
  return out;
};

/** Was beide Köpfe einer Datei gemeinsam haben, und ihr lokaler Kopf. */
const localOf = ({ name, data }: ZipEntry, time: number, date: number) => {
  const encoded = new TextEncoder().encode(name);
  const size = data.length;
  // Beide Köpfe teilen diese Felder, von "version needed" bis zur Länge des Extra-Felds
  // (APPNOTE 4.3.7).
  const common: Field[] = [
    ...([VERSION, UTF8_NAMES, 0, time, date].map((value) => [2, value]) as Field[]),
    [4, crc32(data)],
    [4, size],
    [4, size],
    [2, encoded.length],
    [2, 0],
  ];
  const header = record([[4, 0x04034b50], ...common]);
  return { encoded, data, common, header, length: header.length + encoded.length + size };
};

/** Wo jedes Stück beginnt, wenn sie hintereinander liegen, und zuletzt, wo alle enden. */
const offsets = (lengths: number[]): number[] =>
  lengths.reduce<number[]>(
    (starts, length) => {
      starts.push((starts.at(-1) ?? 0) + length);
      return starts;
    },
    [0],
  );

/** The ZIP file holding these entries, stored as they are, dated `now`. */
export const zipStored = (entries: ZipEntry[], now = new Date()): Uint8Array<ArrayBuffer> => {
  const { time, date } = dosDateTime(now);
  const files = entries.map((entry) => localOf(entry, time, date));
  const starts = offsets(files.map(({ length }) => length));
  const offset = starts.at(-1) ?? 0;
  const central = files.flatMap(({ encoded, common }, index) => {
    // Then comment length, disk, internal and external attributes, and where the header is.
    const tail: Field[] = [
      [2, 0],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, starts[index] ?? 0],
    ];
    return [record([[4, 0x02014b50], [2, VERSION], ...common, ...tail]), encoded];
  });
  const local = files.flatMap(({ header, encoded, data }) => [header, encoded, data]);
  const directory = concat(central);
  const count = entries.length;
  const end = record([
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, directory.length],
    [4, offset],
    [2, 0],
  ]);
  return concat([...local, directory, end]);
};

/** ext4 and APFS take 255 bytes of UTF-8 per name, NTFS 255 UTF-16 units: never more. */
const MAX_NAME_BYTES = 255;
/** Longer than this after the last dot is no extension worth keeping whole. */
const MAX_EXTENSION_BYTES = 32;

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/** The stem shortened, by whole characters, until stem and tail fit into one file name. */
const fitted = (stem: string, tail: string): string => {
  if (byteLength(stem + tail) <= MAX_NAME_BYTES) return stem + tail;
  const chars = Array.from(stem);
  while (chars.length > 0 && byteLength(chars.join("") + tail) > MAX_NAME_BYTES) chars.pop();
  return chars.join("").trimEnd() + tail;
};

/**
 * Names that differ, as the files keep them on disk: a second "Rechnung.pdf" becomes
 * "Rechnung (2).pdf". Compared without case, as Windows and macOS do. A name too long for a
 * file system is shortened before its extension; unzip refuses it otherwise.
 */
export const uniqueNames = (names: string[]): string[] => {
  const taken = new Set<string>();
  return names.map((name) => {
    const dot = name.lastIndexOf(".");
    const [stem, extension] =
      dot > 0 && byteLength(name.slice(dot)) <= MAX_EXTENSION_BYTES
        ? [name.slice(0, dot), name.slice(dot)]
        : [name, ""];
    const numbered = (n: number) => fitted(stem, ` (${n})${extension}`);
    const isFree = (candidate: string) => !taken.has(candidate.toLowerCase());
    // Unter so vielen Nummern, wie Namen vergeben sind, und einer mehr ist immer eine frei.
    const firstFree = () =>
      Array.from({ length: taken.size }, (_, index) => index + 2).find((n) =>
        isFree(numbered(n)),
      ) ?? taken.size + 2;
    const plain = fitted(stem, extension);
    const candidate = isFree(plain) ? plain : numbered(firstFree());
    taken.add(candidate.toLowerCase());
    return candidate;
  });
};
